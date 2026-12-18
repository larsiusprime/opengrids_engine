/** A project's data, one question at a time (SPEC §5, D14): an overview, then the model, the parcel universe, the
 * sales record, the time adjustment, how a grid groups its rows, photos and a review. With an OAK box project, the
 * steps after the model fill themselves: each says what came in, and Next moves on. */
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
import { AddButton } from "../components/AddButton";
import { SmallButton } from "../components/Buttons";
import { Disclose } from "../components/Disclose";
import { FileEntry, FileName } from "../components/FileEntry";
import { Choice, Tick } from "../components/Form";
import { Pill } from "../components/Pill";
import { type Step, StepFoot, StepFrame, StepPage, type StepStatus } from "../components/Steps";
import { TipOn } from "../components/Tip";
import { Waiting } from "../components/Waiting";
import { desktop, useCanPickFile } from "../desktop";
import { day } from "../lib/format";
import { useModelGroup } from "../lib/groups";
import { say, t } from "../wording";
import { GridRows } from "./GridRows";

const d = t.data;
const ORDER = ["overview", "model", "parcels", "sales", "time", "rows", "photos", "review"] as const;
export type Key = (typeof ORDER)[number];

const stepStore = (projectId: string) => `oakshield.data.step.${projectId}`;

/** Open the wizard at this step next time it shows (from the Grid tab: "Change how rows are grouped"). */
export function rememberStep(projectId: string, key: Key) {
  sessionStorage.setItem(stepStore(projectId), key);
}

/** Where the wizard was, kept for the session per project, so a reload opens the same step. */
function useStep(projectId: string, start: Key): [Key, (k: Key) => void] {
  const store = stepStore(projectId);
  const [step, setStep] = useState<Key>(() => {
    const saved = sessionStorage.getItem(store);
    return ORDER.includes(saved as Key) ? (saved as Key) : start;
  });
  return [
    step,
    (k: Key) => {
      sessionStorage.setItem(store, k);
      setStep(k);
    },
  ];
}

function statusOf(key: Key, s: DataSummary): StepStatus {
  if (key === "overview") return "blank";
  const groups = s.groups;
  if (key === "model") return groups.length ? "done" : "blank";
  if (!groups.length) return "blank";
  if (key === "parcels")
    return groups.every((g) => g.with_address) || s.addresses_skipped ? "done" : "attention";
  if (key === "time")
    return groups.some((g) => g.facts.time_adjusted && g.facts.older_more === false) ? "attention" : "done";
  if (key === "photos") return s.photos ? "done" : "blank";
  if (key === "review") return groups.some((g) => g.readiness.errors > 0) ? "blocked" : "done";
  return "done";
}

export function DataWizard({
  projectId,
  summary,
  onFind,
}: {
  projectId: string;
  summary: DataSummary;
  /** Out of Data, to find a parcel and its grid (step 4). */
  onFind: () => void;
}) {
  const has = summary.groups.length > 0;
  const [current, go] = useStep(projectId, has ? "review" : "overview");
  const steps: Step[] = ORDER.map((key) => ({
    key,
    title: d.step[key],
    status: statusOf(key, summary),
    disabled: key !== "overview" && key !== "model" && !has,
  }));
  const at = ORDER.indexOf(current);
  const prev = ORDER[at - 1];
  const after = ORDER[at + 1];
  const nav: Nav = {
    back: prev ? () => go(prev) : null,
    next: after ? { label: d.next({ step: d.step[after] }), onPress: () => go(after) } : null,
    go,
  };
  const page = {
    overview: <Overview nav={nav} />,
    model: <ModelStep projectId={projectId} summary={summary} nav={nav} />,
    parcels: <ParcelsStep projectId={projectId} summary={summary} nav={nav} />,
    sales: <SalesStep summary={summary} nav={nav} />,
    time: <TimeStep summary={summary} nav={nav} />,
    rows: <RowsStep projectId={projectId} summary={summary} nav={nav} />,
    photos: <PhotosStep projectId={projectId} summary={summary} nav={nav} />,
    review: <Review projectId={projectId} summary={summary} nav={nav} onFind={onFind} />,
  }[current];
  return (
    <section className="data" aria-label={d.steps}>
      <StepFrame steps={steps} current={current} go={(k) => go(k as Key)} label={d.steps}>
        {page}
      </StepFrame>
    </section>
  );
}

type Nav = {
  back: (() => void) | null;
  next: { label: string; onPress: () => void } | null;
  go: (k: Key) => void;
};

// ---------- Shared pieces ----------

/** A folder or a file to bring in: the window's own dialog, or, in a browser, its path typed. */
function PickPath({
  kind,
  label,
  onPath,
}: {
  kind: "folder" | "file";
  label: string;
  onPath: (path: string) => void;
}) {
  const canPick = useCanPickFile();
  const [typed, setTyped] = useState("");
  if (canPick)
    return (
      <AddButton
        onPress={async () => {
          const path = kind === "folder" ? await desktop.pickFolder() : await desktop.pickFile();
          if (path) onPath(path);
        }}
      >
        {label}
      </AddButton>
    );
  return (
    <form
      className="data-path"
      onSubmit={(e) => {
        e.preventDefault();
        if (typed.trim()) onPath(typed.trim());
      }}
    >
      <TipOn text={d.noPicker}>
        <AddButton isDisabled>{label}</AddButton>
      </TipOn>
      <span className="entry-slot-or">{d.orPath}</span>
      <input
        className="input data-path-input"
        aria-label={d.path}
        placeholder={d.path}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      <Button type="submit" className="button" isDisabled={!typed.trim()}>
        {d.use}
      </Button>
    </form>
  );
}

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
    <table className="tbl data-facts">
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

// ---------- Overview ----------

function Overview({ nav }: { nav: Nav }) {
  const o = d.overview;
  return (
    <>
      <StepPage title={o.title} lede={o.lede}>
        <ol className="wiz-lede">
          {[o.model, o.parcels, o.sales, o.time, o.photos].map((what) => (
            <li key={what}>{what}</li>
          ))}
        </ol>
      </StepPage>
      <StepFoot next={{ label: o.start, onPress: () => nav.go("model") }} />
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
        <StepFoot back={nav.back} next={nav.next} />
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
          next={onCancel ? null : { label: nav.next?.label ?? "", onPress: () => {}, disabled: true }}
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
        <table className="tbl data-groups" aria-label={m.groups}>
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
        next={
          choosing && noAddresses && nav.next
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
      <StepFoot back={nav.back} next={nav.next} />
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
      <StepFoot back={nav.back} next={nav.next} />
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
      <StepFoot back={nav.back} next={nav.next} />
    </>
  );
}

// ---------- 6. Photos ----------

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
      <StepFoot back={nav.back} next={nav.next} />
    </>
  );
}

// ---------- 7. Review ----------

function Review({
  projectId,
  summary,
  nav,
  onFind,
}: {
  projectId: string;
  summary: DataSummary;
  nav: Nav;
  onFind: () => void;
}) {
  const r = d.review;
  if (!summary.groups.length)
    return (
      <>
        <StepPage title={r.title} lede={r.noModel} />
        <StepFoot back={nav.back} />
      </>
    );
  const errors = summary.groups.reduce((n, g) => n + g.readiness.errors, 0);
  const parcels = summary.groups.reduce((n, g) => n + g.facts.parcels, 0);
  const sales = summary.groups.reduce((n, g) => n + g.facts.sales, 0);
  const change = (k: Key) => <SmallButton onPress={() => nav.go(k)}>{d.change}</SmallButton>;
  return (
    <>
      <StepPage title={r.title}>
        <p className="data-from">
          {errors > 0 ? (
            <>
              <Pill v="bad" /> {r.notReady({ errors })}
            </>
          ) : (
            <>
              <Pill v="ok" /> {r.ready({ parcels, sales })}
            </>
          )}
        </p>
        <ByGroup summary={summary}>
          {(g) => <ReviewGroup projectId={projectId} summary={summary} group={g} change={change} />}
        </ByGroup>
      </StepPage>
      <StepFoot
        back={nav.back}
        next={{ label: r.findParcel, onPress: onFind, disabled: errors > 0, primary: true }}
      />
    </>
  );
}

function ReviewGroup({
  projectId,
  summary,
  group,
  change,
}: {
  projectId: string;
  summary: DataSummary;
  group: GroupSummary;
  change: (k: Key) => React.ReactNode;
}) {
  const r = d.review;
  const setup = useGridSetup(projectId, group.model.model_group);
  const m = group.model;
  const f = group.facts;
  const have = group.with_address?.parcels ?? 0;
  const rows: [string, React.ReactNode][] = [
    [
      r.model,
      <>
        {r.modelValue({ model: say.models.names(m.model), name: m.name })} {change("model")}
      </>,
    ],
    [
      r.parcels,
      <>
        {r.parcelsValue({
          parcels: f.parcels,
          address:
            have === 0 ? r.noAddresses : have >= f.parcels ? r.allAddresses : r.someAddresses({ have }),
        })}{" "}
        {change("parcels")}
      </>,
    ],
    [r.sales, r.salesValue({ sales: f.sales })],
    [r.time, f.time_adjusted ? r.timeYes : r.timeNo],
    [
      r.rows,
      <>
        {r.rowsValue({ names: setup.data ? say.grid.groupList(setup.data.groups) : "…" })} {change("rows")}
      </>,
    ],
    [
      r.photos,
      <>
        {group.with_photo
          ? r.photosValue({ parcels: group.with_photo.parcels, sales: group.with_photo.sales })
          : r.noPhotos}{" "}
        {change("photos")}
      </>,
    ],
  ];
  const notes: { key: string; v: "bad" | "slight"; text: string; fix?: string | null }[] =
    group.readiness.issues.map((i) => ({
      key: `${i.field}-${i.message}`,
      v: i.severity === "error" ? "bad" : "slight",
      text: i.message,
      fix: i.fix,
    }));
  if (have < f.parcels && have > 0 && !summary.addresses_skipped)
    notes.push({ key: "addresses", v: "slight", text: d.parcels.missing({ n: f.parcels - have }) });
  return (
    <>
      <Facts rows={rows} />
      {notes.length > 0 && (
        <>
          <p className="data-sub">{r.toKnow}</p>
          <ul className="data-issues">
            {notes.map((n) => (
              <li key={n.key}>
                <Pill v={n.v} /> {n.text}
                {n.fix && <span className="data-fix"> {r.fix({ fix: n.fix })}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
