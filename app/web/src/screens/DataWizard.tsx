/** A project's data, one question at a time (SPEC §5, D14): an overview, then the model, the parcel universe, the
 * sales record, the time adjustment, how a grid groups its rows, photos and a review. With an OAK box project, the
 * steps after the model fill themselves: each says what came in, and Next moves on. */
import { useState } from "react";
import { Button, Radio, RadioGroup } from "react-aria-components";
import {
  type DataSummary,
  type ModelFacts,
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
import { Callout } from "../components/Callout";
import { Disclose } from "../components/Disclose";
import { FileEntry, FileName } from "../components/FileEntry";
import { Choice } from "../components/Form";
import { Pill } from "../components/Pill";
import { type Step, StepFoot, StepFrame, StepPage, type StepStatus } from "../components/Steps";
import { TipOn } from "../components/Tip";
import { Waiting } from "../components/Waiting";
import { desktop, useCanPickFile } from "../desktop";
import { day } from "../lib/format";
import { t } from "../wording";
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
  if (key === "model") return s.model ? "done" : "blank";
  if (!s.model || !s.facts) return "blank";
  if (key === "parcels") return s.with_address || s.addresses_skipped ? "done" : "attention";
  if (key === "time") return s.facts.time_adjusted && s.facts.older_more === false ? "attention" : "done";
  if (key === "photos") return s.photos ? "done" : "blank";
  if (key === "review") return (s.readiness?.errors ?? 0) > 0 ? "blocked" : "done";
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
  const [current, go] = useStep(projectId, summary.model ? "review" : "overview");
  const steps: Step[] = ORDER.map((key) => ({
    key,
    title: d.step[key],
    status: statusOf(key, summary),
    disabled: key !== "overview" && key !== "model" && !summary.model,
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
    rows: <RowsStep projectId={projectId} nav={nav} />,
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

/** "✓ every parcel", or how many of them, and why it matters. */
function Coverage({ have, all, why }: { have: number | null; all: number; why?: string }) {
  const said =
    have === null || have === 0
      ? d.parcels.none
      : have >= all
        ? d.parcels.every
        : d.parcels.some({ have, all });
  return (
    <>
      {said}
      {why && have ? <span className="data-why"> · {why}</span> : null}
    </>
  );
}

// ---------- Overview ----------

function Overview({ nav }: { nav: Nav }) {
  const o = d.overview;
  const needs: [string, string][] = [
    [o.model, o.modelWhy],
    [o.parcels, o.parcelsWhy],
    [o.sales, o.salesWhy],
    [o.time, o.timeWhy],
    [o.photos, o.photosWhy],
  ];
  return (
    <>
      <StepPage title={o.title} lede={o.lede}>
        <ol className="wiz-lede">
          {needs.map(([what, why]) => (
            <li key={what}>
              <b>{what}</b> · {why}
            </li>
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
  const m = summary.model;
  if (m && !changing)
    return (
      <>
        <StepPage title={d.model.title} lede={d.model.lede}>
          <p className="data-picked">
            <span className="file-label">{d.model.project}</span>
            <FileName filename={m.name} path={m.folder} />
            <span className="file-facts">
              · {d.model.facts({ model: m.model_label, group: m.group_label, date: day(m.imported_at) })}
            </span>
            <SmallButton onPress={() => setChanging(true)}>{d.change}</SmallButton>
          </p>
        </StepPage>
        <StepFoot back={nav.back} next={nav.next} />
      </>
    );
  return (
    <ModelChooser
      projectId={projectId}
      nav={nav}
      onDone={() => {
        setChanging(false);
        nav.go("parcels");
      }}
      {...(m ? { onCancel: () => setChanging(false) } : {})}
    />
  );
}

function ModelKinds() {
  const m = d.model;
  const kinds: [string, string, string, boolean][] = [
    ["oakbox", m.oakbox, m.oakboxWhat, false],
    ["contributions", m.contributions, m.contributionsWhat, true],
    ["coefficients", m.coefficients, m.coefficientsWhat, true],
  ];
  return (
    <RadioGroup className="data-cards" aria-label={m.kinds} value="oakbox">
      {kinds.map(([id, name, what, off]) => (
        <Radio key={id} value={id} className="data-card" isDisabled={off}>
          <span className="radio-dot" aria-hidden="true" />
          <span className="data-card-name">{name}</span>
          <span className="data-card-what">{what}</span>
        </Radio>
      ))}
    </RadioGroup>
  );
}

function ModelChooser({
  projectId,
  nav,
  onDone,
  onCancel,
}: {
  projectId: string;
  nav: Nav;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const inspect = useInspectFolder(projectId);
  const set = useSetModel(projectId);
  const [folder, setFolder] = useState("");
  const [groupId, setGroupId] = useState<string | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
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
        <StepPage title={m.title} lede={m.lede}>
          <ModelKinds />
          <PickPath
            kind="folder"
            label={m.chooseFolder}
            onPath={(path) => {
              setFolder(path);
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

  const group =
    info.groups.find((g) => g.id === groupId) ?? info.groups.find((g) => g.suggested) ?? info.groups[0];
  if (!group) return null;
  const usable = group.models.filter((x) => x.problem === null);
  const model = usable.find((x) => x.id === modelId)?.id ?? group.suggested;
  const notOffered = group.models.filter((x) => x.problem !== null);
  const modelLabel = usable.find((x) => x.id === model)?.label ?? "";

  if (set.isPending)
    return (
      <StepPage title={m.title}>
        <Waiting
          doing={m.importing({ model: modelLabel, group: group.label, folder: info.name })}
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
        <div className="set-grid">
          <Choice
            label={m.group}
            value={group.id}
            options={info.groups.map((g) => [g.id, g.label] as const)}
            aside={Object.fromEntries(
              info.groups
                .filter((g) => g.parcels !== null && g.sales !== null)
                .map((g) => [g.id, m.groupFacts({ parcels: g.parcels ?? 0, sales: g.sales ?? 0 })]),
            )}
            onChange={(v) => {
              setGroupId(v);
              setModelId(null);
            }}
          />
          <Choice
            label={m.modelLabel}
            value={model}
            options={usable.map((x) => [x.id, x.label] as const)}
            onChange={setModelId}
            isDisabled={usable.length === 0}
          />
          {model === "ensemble" && <p className="set-note">{m.ensembleNote}</p>}
        </div>
        {usable.length === 0 && <p className="error">{m.noneUsable}</p>}
        {notOffered.length > 0 && usable.length > 0 && (
          <p className="data-note">
            {m.notOffered({
              models: notOffered
                .map((x) => m.notOfferedOne({ model: x.label, problem: x.problem ?? "" }))
                .join("; "),
            })}
          </p>
        )}
        <Failed error={set.error} />
      </StepPage>
      <StepFoot
        back={onCancel ?? nav.back}
        next={{
          label: m.bringIn,
          disabled: !model,
          onPress: () =>
            model && set.mutate({ folder: info.folder, model_group: group.id, model }, { onSuccess: onDone }),
        }}
      />
    </>
  );
}

// ---------- 2. The parcel universe (F2) ----------

function ParcelsStep({ projectId, summary, nav }: { projectId: string; summary: DataSummary; nav: Nav }) {
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const skip = useSkipAddresses(projectId);
  const f = summary.facts;
  const m = summary.model;
  if (!f || !m) return null;
  const p = d.parcels;
  const have = summary.with_address?.parcels ?? null;
  const noAddresses = summary.with_address === null;
  const rows: [string, React.ReactNode][] = [
    [p.count, p.countValue({ parcels: f.parcels, group: m.group_label })],
    [
      p.address,
      <>
        <Coverage have={have} all={f.parcels} />
        {f.address_sample && have ? (
          <span className="data-why"> · {p.sample({ sample: f.address_sample })}</span>
        ) : null}
      </>,
    ],
    [p.location, <Coverage key="l" have={f.location} all={f.parcels} why={p.locationWhy} />],
    [
      p.neighborhood,
      f.neighborhoods ? (
        <>
          {p.neighborhoods({ n: f.neighborhoods })}
          <span className="data-why"> · {p.neighborhoodWhy}</span>
        </>
      ) : (
        p.none
      ),
    ],
    [p.assessed, <Coverage key="a" have={f.assessed} all={f.parcels} why={p.assessedWhy} />],
    [
      p.characteristics,
      <>
        {p.characteristicsValue({ n: f.characteristics.length })}{" "}
        <Disclose open={showAll} onPress={() => setShowAll(!showAll)}>
          {p.seeThem}
        </Disclose>
      </>,
    ],
  ];
  const choosing = adding || (noAddresses && !summary.addresses_skipped);
  return (
    <>
      <StepPage title={p.title}>
        <FromProject>{!choosing && !summary.addresses && d.nothingToDo}</FromProject>
        <Facts rows={rows} />
        {showAll && (
          <div className="data-chips">
            {f.characteristics.map((c) => (
              <Pill key={c.name} v={null} label={c.label} title={c.name} />
            ))}
          </div>
        )}
        {summary.addresses && !adding && (
          <AddressFile projectId={projectId} summary={summary} onChange={() => setAdding(true)} />
        )}
        {have !== null && have < f.parcels && (
          <MissingAddresses projectId={projectId} count={f.parcels - have} />
        )}
        {noAddresses && summary.addresses_skipped && !adding && (
          <p className="data-note">
            {p.skipped} <SmallButton onPress={() => skip.mutate(false)}>{p.undoSkip}</SmallButton>
          </p>
        )}
        {choosing && (
          <>
            {noAddresses && (
              <Callout summary={p.noAddresses}>
                <p>{p.noAddressesMore}</p>
              </Callout>
            )}
            <AddressChooser
              projectId={projectId}
              parcels={f.parcels}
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
  const f = summary.facts;
  if (!f) return null;
  const s = d.sales;
  const rows: [string, React.ReactNode][] = [[s.count, s.countValue({ sales: f.sales })]];
  if (f.first_sale && f.last_sale)
    rows.push([s.dates, s.datesValue({ first: f.first_sale, last: f.last_sale })]);
  if (f.lowest_price !== null && f.highest_price !== null)
    rows.push([s.prices, s.pricesValue({ low: f.lowest_price, high: f.highest_price })]);
  return (
    <>
      <StepPage title={s.title}>
        <FromProject>{d.nothingToDo}</FromProject>
        <Facts rows={rows} />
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
  const f = summary.facts;
  if (!f) return null;
  return (
    <>
      <StepPage title={d.time.title}>
        <FromProject>{d.nothingToDo}</FromProject>
        <TimeLines facts={f} />
      </StepPage>
      <StepFoot back={nav.back} next={nav.next} />
    </>
  );
}

// ---------- 5. Grid rows ----------

function RowsStep({ projectId, nav }: { projectId: string; nav: Nav }) {
  return (
    <>
      <StepPage title={d.rows.title} lede={d.rows.lede}>
        <GridRows projectId={projectId} />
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
  const c = summary.with_photo;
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
        {c && summary.model && (
          <p className="data-note">
            {ph.coverage({ parcels: c.parcels, sales: c.sales, salesAll: summary.model.sales })}
          </p>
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
  const setup = useGridSetup(projectId, summary.model !== null && summary.model !== undefined);
  const m = summary.model;
  const f = summary.facts;
  const ready = summary.readiness;
  if (!m || !f || !ready)
    return (
      <>
        <StepPage title={r.title} lede={r.noModel} />
        <StepFoot back={nav.back} />
      </>
    );
  const have = summary.with_address?.parcels ?? 0;
  const change = (k: Key) => <SmallButton onPress={() => nav.go(k)}>{d.change}</SmallButton>;
  const rows: [string, React.ReactNode][] = [
    [
      r.model,
      <>
        {r.modelValue({ model: m.model_label, group: m.group_label, name: m.name })} {change("model")}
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
        {r.rowsValue({ names: setup.data?.groups.map((g) => g.name).join(" · ") ?? "…" })} {change("rows")}
      </>,
    ],
    [
      r.photos,
      <>
        {summary.with_photo
          ? r.photosValue({ parcels: summary.with_photo.parcels, sales: summary.with_photo.sales })
          : r.noPhotos}{" "}
        {change("photos")}
      </>,
    ],
  ];
  const notes: { key: string; v: "bad" | "slight"; text: string; fix?: string | null }[] = ready.issues.map(
    (i) => ({
      key: `${i.field}-${i.message}`,
      v: i.severity === "error" ? "bad" : "slight",
      text: i.message,
      fix: i.fix,
    }),
  );
  if (have < f.parcels && have > 0)
    notes.push({ key: "addresses", v: "slight", text: d.parcels.missing({ n: f.parcels - have }) });
  return (
    <>
      <StepPage title={r.title}>
        <p className="data-from">
          {ready.errors > 0 ? (
            <>
              <Pill v="bad" /> {r.notReady({ errors: ready.errors })}
            </>
          ) : (
            <>
              <Pill v="ok" /> {r.ready({ parcels: f.parcels, sales: f.sales })}
            </>
          )}
        </p>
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
      </StepPage>
      <StepFoot
        back={nav.back}
        next={{ label: r.findParcel, onPress: onFind, disabled: ready.errors > 0, primary: true }}
      />
    </>
  );
}
