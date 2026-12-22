/** A project's setup (SPEC §5, D14): a checklist of what the grids use, the model, the parcels, the sales, the time
 * adjustment, how a grid groups its rows and photos. Until it's set up, each opens in a dialog, one after another;
 * the model comes first and the rest open once it's in. With everything in, the same page is the project's settings:
 * an item's Change or Look unfolds it in place, one at a time. */
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button, Radio, RadioGroup } from "react-aria-components";
import {
  type DataSummary,
  type GroupSummary,
  type ModelFacts,
  type ModelSource,
  stopBringingIn,
  useInspectAddresses,
  useInspectFolder,
  useMissingAddresses,
  useRemove,
  useRestore,
  useSetAddresses,
  useSetModel,
  useSetPhotos,
  useSkipAddresses,
} from "../api/data";
import { useGridSetup } from "../api/grids";
import { useRules } from "../api/rules";
import { SmallButton } from "../components/Buttons";
import { Disclose } from "../components/Disclose";
import { FileEntry, FileName } from "../components/FileEntry";
import { Choice, Tick } from "../components/Form";
import { ModalWindow } from "../components/ModalWindow";
import { PickPath } from "../components/PickPath";
import { Pill } from "../components/Pill";
import { StepFoot, StepPage, type StepStatus } from "../components/Steps";
import { Waiting } from "../components/Waiting";
import { day } from "../lib/format";
import { useModelGroup } from "../lib/groups";
import { say, t } from "../wording";
import { CompRules, ResetRules, rulesSummary } from "./CompRules";
import { GridRows } from "./GridRows";

const d = t.data;
const u = t.setup;
export const ORDER = ["model", "parcels", "sales", "time", "rows", "rules", "photos"] as const;
export type Key = (typeof ORDER)[number];

export function isKey(k: string | undefined): k is Key {
  return ORDER.includes(k as Key);
}

function statusOf(key: Key, s: DataSummary): StepStatus {
  const groups = s.groups;
  if (key === "model") return groups.length ? "done" : "blank";
  if (!groups.length) return "blank";
  if (key === "parcels")
    return groups.every((g) => g.with_address) || s.addresses_skipped ? "done" : "attention";
  if (key === "time")
    return groups.some((g) => g.facts.time_adjusted && g.facts.older_more === false) ? "attention" : "done";
  if (key === "photos") return s.photos ? "done" : "blank";
  return "done";
}

/** The checklist, and the dialog of the item open (`step`, from the address: #/projects/<id>/setup/<step>). */
export function Setup({
  projectId,
  summary,
  step,
  go,
  onFind,
}: {
  projectId: string;
  summary: DataSummary;
  step: Key | null;
  /** Open an item's dialog; null closes it. */
  go: (k: Key | null) => void;
  /** Out of setup, to find a parcel and its grid. */
  onFind: () => void;
}) {
  const has = summary.groups.length > 0;
  const errors = summary.groups.reduce((n, g) => n + g.readiness.errors, 0);
  const ready = has && errors === 0;
  // The next to do: the first left blank (photos are optional, so only once all the rest are in).
  const next = ORDER.find((k) => statusOf(k, summary) === "blank");
  // Set up ›, or a project not yet ready: Back and Next through the items. Change… or Look… on a project that's set
  // up: just that item, and Close.
  const [walking, setWalking] = useState(false);
  // Set up, and not walking through: an item unfolds in the list, not in a dialog.
  const inline = ready && !(walking && step !== null);
  return (
    <div className="setup">
      <section className="panel setup-sheet" aria-labelledby="setup-title">
        <h2 id="setup-title">{ready ? u.title : u.first}</h2>
        <p className="setup-lede">{ready ? u.lede : u.firstLede}</p>
        <ol className="setup-list">
          {ORDER.map((k, i) => {
            const status = statusOf(k, summary);
            const locked = k !== "model" && !has;
            const now = k === next && !locked;
            const fold = inline && status !== "blank";
            const open = fold && step === k;
            return (
              <li
                key={k}
                className={[
                  "setup-row",
                  status,
                  now ? "now" : "",
                  locked ? "locked" : "",
                  open ? "open" : "",
                ].join(" ")}
              >
                {locked ? (
                  <span />
                ) : fold ? (
                  <Button
                    className="button setup-fold"
                    aria-expanded={open}
                    onPress={() => {
                      setWalking(false);
                      go(open ? null : k);
                    }}
                  >
                    <ChevronRight aria-hidden="true" size="1em" className="disclose-icon" />
                    {k === "sales" || k === "time" ? u.look : u.change}
                  </Button>
                ) : (
                  <Button
                    className={now ? "button button-primary" : "button"}
                    onPress={() => {
                      setWalking(true);
                      go(k);
                    }}
                  >
                    {status === "blank" ? u.setUp : k === "sales" || k === "time" ? u.look : u.change}
                  </Button>
                )}
                <span className="setup-dot" aria-hidden="true">
                  {status === "done" ? "✓" : status === "attention" ? "!" : i + 1}
                </span>
                <span className="setup-name">{d.step[k]}</span>
                <span className="setup-value">
                  {locked ? u.locked : <ItemValue projectId={projectId} summary={summary} k={k} />}
                </span>
                {open && (
                  <div className="setup-panel">
                    <Item projectId={projectId} summary={summary} step={k} go={go} walking={false} inline />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {has && (
          <>
            <ByGroup summary={summary}>
              {(g) => <Notes summary={summary} group={g} many={summary.groups.length > 1} />}
            </ByGroup>
            <div className="setup-foot">
              {errors > 0 && (
                <span>
                  <Pill v="bad" /> {d.review.notReady({ errors })}
                </span>
              )}
              <span className="wiz-grow" />
              <Button className="button button-primary" isDisabled={!ready} onPress={onFind}>
                {u.findParcel}
              </Button>
            </div>
          </>
        )}
      </section>
      <ModalWindow
        title={
          step === null
            ? u.title
            : walking || !ready
              ? `${d.step[step]} · ${u.of({ n: ORDER.indexOf(step) + 1, all: ORDER.length })}`
              : d.step[step]
        }
        isOpen={step !== null && !inline}
        onClose={() => {
          setWalking(false);
          go(null);
        }}
        className={step ? `setup-modal setup-modal-${step}` : "setup-modal"}
        dismissable={false}
      >
        <div className="setup-step">
          {step && (
            <Item projectId={projectId} summary={summary} step={step} go={go} walking={walking || !ready} />
          )}
        </div>
      </ModalWindow>
    </div>
  );
}

/** One item's page. In a dialog, walking through: Back goes to the item before; Next to the one after, Done (the
 * last) back to the list. Unfolded in the list (`inline`), neither: only the page's own buttons. Before the model is
 * in, only the model's item opens. */
function Item({
  projectId,
  summary,
  step,
  go,
  walking,
  inline = false,
}: {
  projectId: string;
  summary: DataSummary;
  step: Key;
  go: (k: Key | null) => void;
  walking: boolean;
  inline?: boolean;
}) {
  const has = summary.groups.length > 0;
  const at = ORDER.indexOf(step);
  const prev = ORDER[at - 1];
  const after = ORDER[at + 1];
  const close = () => go(null);
  const nav: Nav = inline
    ? { back: null, next: null, go }
    : !walking
      ? { back: close, backLabel: u.close, next: null, go: close }
      : {
          back: prev && has ? () => go(prev) : () => go(null),
          backLabel: prev && has ? undefined : u.close,
          next: after
            ? { label: d.next({ step: d.step[after] }), onPress: () => go(after) }
            : { label: u.done, onPress: () => go(null) },
          go,
        };
  if (step !== "model" && !has) return <ModelStep projectId={projectId} summary={summary} nav={nav} />;
  return {
    model: <ModelStep projectId={projectId} summary={summary} nav={nav} />,
    parcels: <ParcelsStep projectId={projectId} summary={summary} nav={nav} />,
    sales: <SalesStep summary={summary} nav={nav} />,
    time: <TimeStep summary={summary} nav={nav} />,
    rows: <RowsStep projectId={projectId} summary={summary} nav={nav} />,
    rules: <RulesStep projectId={projectId} summary={summary} nav={nav} />,
    photos: <PhotosStep projectId={projectId} summary={summary} nav={nav} />,
  }[step];
}

type Nav = {
  /** None when the item's unfolded in the list. */
  back: (() => void) | null;
  /** Back's words, if not Back: Close, on the first. */
  backLabel?: string | undefined;
  next: { label: string; onPress: () => void } | null;
  go: (k: Key | null) => void;
};

/** What an item holds, in a line beside its name. */
function ItemValue({ projectId, summary, k }: { projectId: string; summary: DataSummary; k: Key }) {
  const r = d.review;
  const gs = summary.groups;
  const one = gs.length === 1 ? gs[0] : undefined;
  if (!gs.length) return <>{u.notYet}</>;
  const sum = (f: (g: GroupSummary) => number) => gs.reduce((n, g) => n + f(g), 0);
  if (k === "model")
    return (
      <>
        {one
          ? r.modelValue({ model: say.models.names(one.model.model), name: one.model.name })
          : u.groups({ n: gs.length, names: gs.map((g) => g.model.group_label).join(", ") })}
      </>
    );
  if (k === "parcels") {
    const all = sum((g) => g.facts.parcels);
    const have = sum((g) => g.with_address?.parcels ?? 0);
    return (
      <>
        {u.parcels({
          parcels: all,
          address: have === 0 ? r.noAddresses : have >= all ? r.allAddresses : r.someAddresses({ have }),
        })}
      </>
    );
  }
  if (k === "sales") return <>{u.sales({ sales: sum((g) => g.facts.sales) })}</>;
  if (k === "time") return <>{gs.some((g) => g.facts.time_adjusted) ? r.timeYes : r.timeNo}</>;
  if (k === "rows")
    return one ? <RowsValue projectId={projectId} group={one.model.model_group} /> : u.rowsMany;
  if (k === "rules")
    return one ? <RulesValue projectId={projectId} group={one.model.model_group} /> : u.rulesMany;
  if (!summary.photos) return <>{u.optional}</>;
  return (
    <>
      {u.photos({
        parcels: sum((g) => g.with_photo?.parcels ?? 0),
        sales: sum((g) => g.with_photo?.sales ?? 0),
      })}
    </>
  );
}

function RowsValue({ projectId, group }: { projectId: string; group: string }) {
  const setup = useGridSetup(projectId, group);
  return <>{setup.data ? say.grid.groupList(setup.data.groups) : "…"}</>;
}

function RulesValue({ projectId, group }: { projectId: string; group: string }) {
  const rules = useRules(projectId, group);
  return <>{rules.data ? rulesSummary(rules.data.rules) : "…"}</>;
}

// ---------- Shared pieces ----------

function Failed({ error }: { error: Error | null }) {
  return error ? <p className="error">{error.message}</p> : null;
}

/** ✓ From your OAK box project, and what that means for this step. */
function FromProject({ children }: { children?: React.ReactNode }) {
  return (
    <p className="data-from">
      <Pill v="ok" label={d.fromProject} />
      {children}
    </p>
  );
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <table className="tbl house data-facts">
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row" className="data-fact-name">
              {name}
            </th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** "✓ every parcel", or how many of them. */
function coverage(have: number | null, all: number): string {
  return have === null || have === 0
    ? d.parcels.none
    : have >= all
      ? d.parcels.every
      : d.parcels.some({ have, all });
}

/** Each model group's part of a step, under the group's name when there's more than one. */
function ByGroup({
  summary,
  children,
}: {
  summary: DataSummary;
  children: (g: GroupSummary) => React.ReactNode;
}) {
  const many = summary.groups.length > 1;
  return (
    <>
      {summary.groups.map((g) => (
        <section className="data-group" key={g.model.model_group} aria-label={g.model.group_label}>
          {many && <h3 className="data-sub">{g.model.group_label}</h3>}
          {children(g)}
        </section>
      ))}
    </>
  );
}

// ---------- 1. Model (F1) ----------

function ModelStep({ projectId, summary, nav }: { projectId: string; summary: DataSummary; nav: Nav }) {
  const [changing, setChanging] = useState(false);
  const first = summary.groups[0]?.model;
  if (first && !changing)
    return (
      <>
        <StepPage title={d.model.title}>
          <p className="data-picked">
            <span className="file-label">{d.model.project}</span>
            <FileName filename={first.name} path={first.folder} />
            <SmallButton onPress={() => setChanging(true)}>{d.change}</SmallButton>
          </p>
          <Facts
            rows={summary.groups.map((g) => [
              g.model.group_label,
              d.model.brought({ model: say.models.names(g.model.model), date: day(g.model.imported_at) }),
            ])}
          />
        </StepPage>
        <StepFoot back={nav.back} backLabel={nav.backLabel} next={nav.next} />
      </>
    );
  return (
    <ModelChooser
      projectId={projectId}
      had={summary.groups.map((g) => g.model)}
      nav={nav}
      onDone={() => {
        setChanging(false);
        nav.go("parcels");
      }}
      {...(first ? { onCancel: () => setChanging(false) } : {})}
    />
  );
}

function ModelKinds() {
  const m = d.model;
  const kinds: [string, string, boolean][] = [
    ["oakbox", m.oakbox, false],
    ["contributions", m.contributions, true],
    ["coefficients", m.coefficients, true],
  ];
  return (
    <RadioGroup className="data-cards" aria-label={m.kinds} value="oakbox">
      {kinds.map(([id, name, off]) => (
        <Radio key={id} value={id} className="data-card" isDisabled={off}>
          <span className="radio-dot" aria-hidden="true" />
          <span className="data-card-name">{name}</span>
        </Radio>
      ))}
    </RadioGroup>
  );
}

function ModelChooser({
  projectId,
  had,
  nav,
  onDone,
  onCancel,
}: {
  projectId: string;
  /** The models the project has now: chosen again to start with, when they're in the folder. */
  had: ModelSource[];
  nav: Nav;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const inspect = useInspectFolder(projectId);
  const set = useSetModel(projectId);
  const [folder, setFolder] = useState("");
  // The groups chosen, each with its model (null: the suggested one). Unset until the user changes something.
  const [chosen, setChosen] = useState<Record<string, string | null> | null>(null);
  const info = inspect.data;
  const m = d.model;

  if (inspect.isPending)
    return (
      <StepPage title={m.title}>
        <Waiting doing={m.inspecting({ folder })} onCancel={() => inspect.reset()} />
      </StepPage>
    );
  if (!info)
    return (
      <>
        <StepPage title={m.title}>
          <ModelKinds />
          <PickPath
            kind="folder"
            label={m.chooseFolder}
            onPath={(path) => {
              setFolder(path);
              setChosen(null);
              inspect.mutate(path);
            }}
          />
          <Failed error={inspect.error} />
        </StepPage>
        <StepFoot
          back={onCancel ?? nav.back}
          backLabel={onCancel ? undefined : nav.backLabel}
          next={onCancel || !nav.next ? null : { label: nav.next.label, onPress: () => {}, disabled: true }}
          note={onCancel ? undefined : m.chooseFirst}
        />
      </>
    );

  const usable = (g: (typeof info.groups)[number]) =>
    g.models.filter((x) => x.problem === null).map((x) => x.id);
  // To start with: the groups the project has from this folder, with their models; else the first group a grid can
  // use.
  const start: Record<string, string | null> = {};
  for (const h of had)
    if (h.folder === info.folder && info.groups.some((g) => g.id === h.model_group))
      start[h.model_group] = h.model;
  const firstUsable = info.groups.find((g) => usable(g).length > 0);
  if (Object.keys(start).length === 0 && firstUsable) start[firstUsable.id] = null;
  const picks = chosen ?? start;
  const modelOf = (g: (typeof info.groups)[number]) => {
    const p = picks[g.id];
    return p && usable(g).includes(p) ? p : g.suggested;
  };
  const pick = (id: string, model: string | null | undefined) => {
    const next = { ...picks };
    if (model === undefined) delete next[id];
    else next[id] = model;
    setChosen(next);
  };
  const groups = info.groups
    .filter((g) => g.id in picks)
    .map((g) => ({ model_group: g.id, model: modelOf(g) ?? "" }))
    .filter((g) => g.model);

  if (set.isPending)
    return (
      <StepPage title={m.title}>
        <Waiting
          doing={m.importing({
            groups: info.groups
              .filter((g) => g.id in picks)
              .map((g) => g.label)
              .join(", "),
            folder: info.name,
          })}
          onCancel={() => void stopBringingIn(projectId)}
        />
      </StepPage>
    );
  return (
    <>
      <StepPage title={m.title}>
        <p className="data-picked">
          <span className="file-label">{m.project}</span>
          <FileName filename={info.name} path={info.folder} />
          <SmallButton onPress={() => inspect.reset()}>{d.change}</SmallButton>
        </p>
        <table className="tbl house data-groups" aria-label={m.groups}>
          <thead>
            <tr>
              <th>{m.group}</th>
              <th>{m.modelLabel}</th>
            </tr>
          </thead>
          <tbody>
            {info.groups.map((g) => {
              const models = usable(g);
              const on = g.id in picks;
              return (
                <tr key={g.id}>
                  <td>
                    <Tick
                      isSelected={on}
                      isDisabled={models.length === 0}
                      onChange={(v) => pick(g.id, v ? null : undefined)}
                    >
                      {g.parcels !== null && g.sales !== null
                        ? m.groupFacts({ group: g.label, parcels: g.parcels, sales: g.sales })
                        : g.label}
                    </Tick>
                  </td>
                  <td>
                    {models.length === 0 ? (
                      <span className="data-why">{m.noneUsable}</span>
                    ) : (
                      <Choice
                        label={m.modelFor({ group: g.label })}
                        hideLabel
                        value={modelOf(g)}
                        options={models.map((id) => [id, say.models.names(id)] as const)}
                        onChange={(v) => pick(g.id, v)}
                        isDisabled={!on}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Failed error={set.error} />
      </StepPage>
      <StepFoot
        back={onCancel ?? nav.back}
        backLabel={onCancel ? undefined : nav.backLabel}
        next={{
          label: m.bringIn,
          disabled: groups.length === 0,
          onPress: () => set.mutate({ folder: info.folder, groups }, { onSuccess: onDone }),
        }}
        {...(groups.length === 0 ? { note: m.chooseGroup } : {})}
      />
    </>
  );
}

// ---------- 2. The parcel universe (F2) ----------

function ParcelsStep({ projectId, summary, nav }: { projectId: string; summary: DataSummary; nav: Nav }) {
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState<string | null>(null);
  const skip = useSkipAddresses(projectId);
  if (!summary.groups.length) return null;
  const p = d.parcels;
  const noAddresses = summary.groups.every((g) => g.with_address === null);
  const parcels = summary.groups.reduce((n, g) => n + g.facts.parcels, 0);
  const have = noAddresses ? null : summary.groups.reduce((n, g) => n + (g.with_address?.parcels ?? 0), 0);
  const rows = (g: GroupSummary): [string, React.ReactNode][] => {
    const f = g.facts;
    const got = g.with_address?.parcels ?? null;
    return [
      [p.count, p.countValue({ parcels: f.parcels })],
      [
        p.address,
        f.address_sample && got
          ? t.format.then({ first: coverage(got, f.parcels), second: p.sample({ sample: f.address_sample }) })
          : coverage(got, f.parcels),
      ],
      [p.location, coverage(f.location, f.parcels)],
      [p.neighborhood, f.neighborhoods ? p.neighborhoods({ n: f.neighborhoods }) : p.none],
      [p.assessed, coverage(f.assessed, f.parcels)],
      [
        p.characteristics,
        <>
          {p.characteristicsValue({ n: f.characteristics.length })}{" "}
          <Disclose
            open={showAll === g.model.model_group}
            onPress={() => setShowAll(showAll === g.model.model_group ? null : g.model.model_group)}
          >
            {p.seeThem}
          </Disclose>
        </>,
      ],
    ];
  };
  const choosing = adding || (noAddresses && !summary.addresses_skipped);
  return (
    <>
      <StepPage title={p.title}>
        <FromProject>{!choosing && !summary.addresses && d.nothingToDo}</FromProject>
        <ByGroup summary={summary}>
          {(g) => (
            <>
              <Facts rows={rows(g)} />
              {showAll === g.model.model_group && (
                <div className="data-chips">
                  {g.facts.characteristics.map((c) => (
                    <Pill key={c.name} v={null} label={say.fields.names(c.name)} title={c.name} />
                  ))}
                </div>
              )}
            </>
          )}
        </ByGroup>
        {summary.addresses && !adding && (
          <AddressFile projectId={projectId} summary={summary} onChange={() => setAdding(true)} />
        )}
        {have !== null && have < parcels && <MissingAddresses projectId={projectId} count={parcels - have} />}
        {noAddresses && summary.addresses_skipped && !adding && (
          <p className="data-note">
            {p.skipped} <SmallButton onPress={() => skip.mutate(false)}>{p.undoSkip}</SmallButton>
          </p>
        )}
        {choosing && (
          <>
            {noAddresses && (
              <p className="data-note">
                <Pill v="slight" /> {p.noAddresses}
              </p>
            )}
            <AddressChooser
              projectId={projectId}
              parcels={parcels}
              onDone={() => setAdding(false)}
              {...(adding ? { onCancel: () => setAdding(false) } : {})}
            />
          </>
        )}
      </StepPage>
      <StepFoot
        back={nav.back}
        backLabel={nav.backLabel}
        next={
          choosing && noAddresses
            ? { label: p.skip, onPress: () => skip.mutate(true, { onSuccess: () => nav.go("sales") }) }
            : nav.next
        }
      />
    </>
  );
}

function AddressFile({
  projectId,
  summary,
  onChange,
}: {
  projectId: string;
  summary: DataSummary;
  onChange: () => void;
}) {
  const remove = useRemove(projectId);
  const restore = useRestore(projectId);
  const a = summary.addresses;
  if (!a) return null;
  return (
    <FileEntry
      name={d.parcels.file}
      filename={a.filename}
      path={a.path}
      facts={d.parcels.fileFacts({ address: a.address_column, key: a.key_column })}
      actions={<SmallButton onPress={onChange}>{d.change}</SmallButton>}
      onRemove={() => remove.mutate("addresses")}
      undo={() => restore.mutate("addresses")}
    />
  );
}

function MissingAddresses({ projectId, count }: { projectId: string; count: number }) {
  const [open, setOpen] = useState(false);
  const missing = useMissingAddresses(projectId, open);
  const p = d.parcels;
  return (
    <div className="data-note">
      {p.missing({ n: count })}{" "}
      <Disclose open={open} onPress={() => setOpen(!open)}>
        {p.seeWhich}
      </Disclose>
      {open && missing.data && (
        <>
          <ul className="data-missing" aria-label={p.missingList}>
            {missing.data.keys.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
          {missing.data.count > missing.data.keys.length && (
            <p>{p.missingMore({ n: missing.data.count - missing.data.keys.length })}</p>
          )}
        </>
      )}
    </div>
  );
}

function AddressChooser({
  projectId,
  parcels,
  onDone,
  onCancel,
}: {
  projectId: string;
  parcels: number;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const inspect = useInspectAddresses(projectId);
  const set = useSetAddresses(projectId);
  const [file, setFile] = useState("");
  const [keyColumn, setKeyColumn] = useState<string | null>(null);
  const [addressColumn, setAddressColumn] = useState<string | null>(null);
  const info = inspect.data;
  const name = file.split(/[\\/]/).pop() ?? file;
  const p = d.parcels;

  if (inspect.isPending || set.isPending)
    return (
      <Waiting
        doing={inspect.isPending ? p.inspecting({ file: name }) : p.importing({ file: name })}
        {...(inspect.isPending ? { onCancel: () => inspect.reset() } : {})}
      />
    );
  if (!info)
    return (
      <div className="data-path">
        <PickPath
          kind="file"
          label={p.addFile}
          onPath={(path) => {
            setFile(path);
            inspect.mutate(path);
          }}
        />
        {onCancel && <SmallButton onPress={onCancel}>{d.cancel}</SmallButton>}
        <Failed error={inspect.error} />
      </div>
    );
  const key = keyColumn ?? info.key_column;
  const address = addressColumn ?? info.address_column;
  const columns = info.columns.map((c) => [c, c] as const);
  return (
    <FileEntry
      form
      name={p.file}
      filename={info.filename}
      path={info.path}
      onRemove={() => inspect.reset()}
      removeLabel={d.cancel}
    >
      <div className="set-grid">
        <Choice label={p.keyColumn} value={key} options={columns} onChange={setKeyColumn} />
        {keyColumn === null && info.key_matches !== null && (
          <p className="set-note">{p.keyMatches({ matched: info.key_matches, parcels })}</p>
        )}
        <Choice label={p.addressColumn} value={address} options={columns} onChange={setAddressColumn} />
      </div>
      <Failed error={set.error} />
      <div className="form-actions">
        <Button
          className="button button-primary"
          isDisabled={!key || !address}
          onPress={() =>
            key &&
            address &&
            set.mutate({ path: info.path, key_column: key, address_column: address }, { onSuccess: onDone })
          }
        >
          {p.bringIn}
        </Button>
      </div>
    </FileEntry>
  );
}

// ---------- 3. The sales record, 4. Time adjustment (from the project) ----------

function SalesStep({ summary, nav }: { summary: DataSummary; nav: Nav }) {
  const s = d.sales;
  const rows = (f: ModelFacts) => {
    const out: [string, React.ReactNode][] = [[s.count, s.countValue({ sales: f.sales })]];
    if (f.first_sale && f.last_sale)
      out.push([s.dates, s.datesValue({ first: f.first_sale, last: f.last_sale })]);
    if (f.lowest_price !== null && f.highest_price !== null)
      out.push([s.prices, s.pricesValue({ low: f.lowest_price, high: f.highest_price })]);
    return out;
  };
  return (
    <>
      <StepPage title={s.title}>
        <FromProject>{d.nothingToDo}</FromProject>
        <ByGroup summary={summary}>{(g) => <Facts rows={rows(g.facts)} />}</ByGroup>
      </StepPage>
      <StepFoot back={nav.back} backLabel={nav.backLabel} next={nav.next} />
    </>
  );
}

function TimeLines({ facts }: { facts: ModelFacts }) {
  const s = d.time;
  if (!facts.time_adjusted) return <p className="data-note">{s.notAdjusted}</p>;
  return (
    <>
      <p className="data-note">{s.adjusted}</p>
      {facts.time_median_pct !== null && (
        <p className="data-note">{s.median({ pct: facts.time_median_pct })}</p>
      )}
      {facts.older_more !== null && (
        <p className="data-note">{facts.older_more ? s.olderMore : s.olderLess}</p>
      )}
    </>
  );
}

function TimeStep({ summary, nav }: { summary: DataSummary; nav: Nav }) {
  return (
    <>
      <StepPage title={d.time.title}>
        <FromProject>{d.nothingToDo}</FromProject>
        <ByGroup summary={summary}>{(g) => <TimeLines facts={g.facts} />}</ByGroup>
      </StepPage>
      <StepFoot back={nav.back} backLabel={nav.backLabel} next={nav.next} />
    </>
  );
}

// ---------- 5. Grid rows ----------

function RowsStep({ projectId, summary, nav }: { projectId: string; summary: DataSummary; nav: Nav }) {
  const [group, setGroup] = useModelGroup(projectId, summary);
  return (
    <>
      <StepPage title={d.rows.title}>
        {summary.groups.length > 1 && (
          <Choice
            label={d.rows.group}
            value={group}
            options={summary.groups.map((g) => [g.model.model_group, g.model.group_label] as const)}
            onChange={setGroup}
          />
        )}
        {group && <GridRows key={group} projectId={projectId} group={group} />}
      </StepPage>
      <StepFoot back={nav.back} backLabel={nav.backLabel} next={nav.next} />
    </>
  );
}

// ---------- 6. Comp rules ----------

function RulesStep({ projectId, summary, nav }: { projectId: string; summary: DataSummary; nav: Nav }) {
  const [group, setGroup] = useModelGroup(projectId, summary);
  return (
    <>
      <StepPage>
        {summary.groups.length > 1 && (
          <Choice
            label={t.rules.group}
            value={group}
            options={summary.groups.map((g) => [g.model.model_group, g.model.group_label] as const)}
            onChange={setGroup}
          />
        )}
        {group && <CompRules key={group} projectId={projectId} group={group} />}
      </StepPage>
      <StepFoot
        left={group && <ResetRules key={group} projectId={projectId} group={group} />}
        back={nav.back}
        backLabel={nav.backLabel}
        next={nav.next}
      />
    </>
  );
}

// ---------- 7. Photos ----------

function PhotosStep({ projectId, summary, nav }: { projectId: string; summary: DataSummary; nav: Nav }) {
  const [changing, setChanging] = useState(false);
  const [folder, setFolder] = useState("");
  const set = useSetPhotos(projectId);
  const remove = useRemove(projectId);
  const restore = useRestore(projectId);
  const ph = d.photos;
  const p = summary.photos;
  const c = summary.groups.reduce(
    (n, g) =>
      g.with_photo ? { parcels: n.parcels + g.with_photo.parcels, sales: n.sales + g.with_photo.sales } : n,
    { parcels: 0, sales: 0 },
  );
  const salesAll = summary.groups.reduce((n, g) => n + g.model.sales, 0);
  let body: React.ReactNode;
  if (set.isPending)
    body = <Waiting doing={ph.importing({ folder: folder.split(/[\\/]/).pop() ?? folder })} />;
  else if (p && !changing)
    body = (
      <>
        <FileEntry
          name={ph.name}
          filename={p.name}
          path={p.folder}
          facts={ph.facts({ files: p.files })}
          actions={<SmallButton onPress={() => setChanging(true)}>{d.change}</SmallButton>}
          onRemove={() => remove.mutate("photos")}
          undo={() => restore.mutate("photos")}
        />
        {summary.groups.length > 0 && (
          <p className="data-note">{ph.coverage({ parcels: c.parcels, sales: c.sales, salesAll })}</p>
        )}
      </>
    );
  else
    body = (
      <div className="data-path">
        <PickPath
          kind="folder"
          label={d.chooseFolder}
          onPath={(path) => {
            setFolder(path);
            set.mutate(path, { onSuccess: () => setChanging(false) });
          }}
        />
        {changing && <SmallButton onPress={() => setChanging(false)}>{d.cancel}</SmallButton>}
        <Failed error={set.error} />
      </div>
    );
  return (
    <>
      <StepPage title={ph.title} lede={ph.lede}>
        {body}
      </StepPage>
      <StepFoot back={nav.back} backLabel={nav.backLabel} next={nav.next} />
    </>
  );
}

// ---------- What to know ----------

/** The engine's notes on a model group's data, and parcels without an address, under the checklist. */
function Notes({ summary, group, many }: { summary: DataSummary; group: GroupSummary; many: boolean }) {
  const r = d.review;
  const f = group.facts;
  const have = group.with_address?.parcels ?? 0;
  const notes: { key: string; v: "bad" | "slight"; text: string; fix?: string | null }[] =
    group.readiness.issues.map((i) => ({
      key: `${i.field}-${i.message}`,
      v: i.severity === "error" ? "bad" : "slight",
      text: i.message,
      fix: i.fix,
    }));
  if (have < f.parcels && have > 0 && !summary.addresses_skipped)
    notes.push({ key: "addresses", v: "slight", text: d.parcels.missing({ n: f.parcels - have }) });
  if (!notes.length) return null;
  return (
    <>
      <p className="data-sub">{many ? u.toKnow({ group: group.model.group_label }) : r.toKnow}</p>
      <ul className="data-issues">
        {notes.map((n) => (
          <li key={n.key}>
            <Pill v={n.v} /> {n.text}
            {n.fix && <span className="data-fix"> {r.fix({ fix: n.fix })}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}
