/** A project's data (SPEC step 3): the model and its sales, the addresses, the photos, each an entry of its own, and
 * whether the engine can build grids from them. */
import { type ReactNode, useState } from "react";
import { Button } from "react-aria-components";
import {
  type DataSummary,
  stopBringingIn,
  useInspectAddresses,
  useInspectFolder,
  useRemove,
  useRestore,
  useSetAddresses,
  useSetModel,
  useSetPhotos,
} from "../api/data";
import { AddButton } from "../components/AddButton";
import { SmallButton } from "../components/Buttons";
import { Callout } from "../components/Callout";
import { FileEntry, FileSlot } from "../components/FileEntry";
import { Choice } from "../components/Form";
import { Pill } from "../components/Pill";
import { RemoveButton } from "../components/RemoveButton";
import { TipOn } from "../components/Tip";
import { Waiting } from "../components/Waiting";
import { desktop, useCanPickFile } from "../desktop";
import { day } from "../lib/format";
import { t } from "../wording";

const d = t.data;

export function ProjectData({ projectId, summary }: { projectId: string; summary: DataSummary }) {
  return (
    <section className="data" aria-labelledby="data-title">
      <h2 id="data-title">{d.heading}</h2>
      <p className="data-lede">{d.lede}</p>
      <div className="entry-list data-list">
        <ModelSource projectId={projectId} summary={summary} />
        <AddressSource projectId={projectId} summary={summary} />
        <PhotoSource projectId={projectId} summary={summary} />
      </div>
      <Readiness summary={summary} />
    </section>
  );
}

/** A folder or a file to bring in: the window's own dialog, or, in a browser, its path typed. */
function PickPath({ kind, onPath }: { kind: "folder" | "file"; onPath: (path: string) => void }) {
  const canPick = useCanPickFile();
  const [typed, setTyped] = useState("");
  const label = kind === "folder" ? d.chooseFolder : d.chooseFile;
  if (canPick)
    return (
      <AddButton
        primary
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

/** Where a source will go: what it is, and the way to choose it. */
function Slot({
  name,
  what,
  children,
  onCancel,
}: {
  name: string;
  what: string;
  children: ReactNode;
  onCancel?: (() => void) | undefined;
}) {
  return (
    <FileSlot>
      <span className="data-slot-what">
        <span className="file-label">{name}</span> {what}
      </span>
      {children}
      {onCancel && (
        <span className="entry-acts">
          <RemoveButton what={d.cancel} label={d.cancel} onPress={onCancel} />
        </span>
      )}
    </FileSlot>
  );
}

function Failed({ error }: { error: Error | null }) {
  return error ? <p className="error">{error.message}</p> : null;
}

// ---------- The model ----------

function ModelSource({ projectId, summary }: { projectId: string; summary: DataSummary }) {
  const [changing, setChanging] = useState(false);
  const remove = useRemove(projectId);
  const restore = useRestore(projectId);
  const m = summary.model;
  if (m && !changing)
    return (
      <FileEntry
        name={d.model.name}
        filename={m.name}
        path={m.folder}
        facts={d.model.facts({
          model: m.model_label,
          group: m.group_label,
          sales: m.sales,
          parcels: m.parcels,
          date: day(m.imported_at),
        })}
        actions={<SmallButton onPress={() => setChanging(true)}>{d.change}</SmallButton>}
        onRemove={() => remove.mutate("model")}
        undo={() => restore.mutate("model")}
      />
    );
  return (
    <ModelChooser
      projectId={projectId}
      onDone={() => setChanging(false)}
      {...(m ? { onCancel: () => setChanging(false) } : {})}
    />
  );
}

function ModelChooser({
  projectId,
  onDone,
  onCancel,
}: {
  projectId: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const inspect = useInspectFolder(projectId);
  const set = useSetModel(projectId);
  const [folder, setFolder] = useState("");
  const [groupId, setGroupId] = useState<string | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
  const info = inspect.data;

  if (inspect.isPending)
    return (
      <FileSlot>
        <Waiting doing={d.model.inspecting({ folder })} onCancel={() => inspect.reset()} />
      </FileSlot>
    );
  if (!info)
    return (
      <Slot name={d.model.name} what={d.model.slot} onCancel={onCancel}>
        <PickPath
          kind="folder"
          onPath={(path) => {
            setFolder(path);
            inspect.mutate(path);
          }}
        />
        <Failed error={inspect.error} />
      </Slot>
    );

  const group =
    info.groups.find((g) => g.id === groupId) ?? info.groups.find((g) => g.suggested) ?? info.groups[0];
  if (!group) return null;
  const usable = group.models.filter((m) => m.problem === null);
  const model = usable.find((m) => m.id === modelId)?.id ?? group.suggested;
  const notOffered = group.models.filter((m) => m.problem !== null);
  const modelLabel = usable.find((m) => m.id === model)?.label ?? "";

  if (set.isPending)
    return (
      <FileSlot>
        <Waiting
          doing={d.model.importing({ model: modelLabel, group: group.label, folder: info.name })}
          onCancel={() => void stopBringingIn(projectId)}
        />
      </FileSlot>
    );
  return (
    <FileEntry
      form
      name={d.model.name}
      filename={info.name}
      path={info.folder}
      onRemove={() => inspect.reset()}
      removeLabel={d.cancel}
    >
      <div className="set-grid">
        <Choice
          label={d.model.group}
          value={group.id}
          options={info.groups.map((g) => [g.id, g.label] as const)}
          aside={Object.fromEntries(
            info.groups
              .filter((g) => g.parcels !== null && g.sales !== null)
              .map((g) => [g.id, d.model.groupFacts({ parcels: g.parcels ?? 0, sales: g.sales ?? 0 })]),
          )}
          onChange={(v) => {
            setGroupId(v);
            setModelId(null);
          }}
        />
        <Choice
          label={d.model.modelLabel}
          value={model}
          options={usable.map((m) => [m.id, m.label] as const)}
          onChange={setModelId}
          isDisabled={usable.length === 0}
        />
        {model === "ensemble" && <p className="set-note">{d.model.ensembleNote}</p>}
      </div>
      {usable.length === 0 && <p className="error">{d.model.noneUsable}</p>}
      {notOffered.length > 0 && usable.length > 0 && (
        <p className="data-note">
          {d.model.notOffered({
            models: notOffered
              .map((m) => d.model.notOfferedOne({ model: m.label, problem: m.problem ?? "" }))
              .join("; "),
          })}
        </p>
      )}
      <Failed error={set.error} />
      <div className="form-actions">
        <Button
          className="button button-primary"
          isDisabled={!model}
          onPress={() =>
            model && set.mutate({ folder: info.folder, model_group: group.id, model }, { onSuccess: onDone })
          }
        >
          {d.bringIn}
        </Button>
      </div>
    </FileEntry>
  );
}

// ---------- Addresses ----------

function AddressSource({ projectId, summary }: { projectId: string; summary: DataSummary }) {
  const [changing, setChanging] = useState(false);
  const remove = useRemove(projectId);
  const restore = useRestore(projectId);
  const a = summary.addresses;
  if (a && !changing) {
    const c = summary.with_address;
    return (
      <FileEntry
        name={d.addresses.name}
        filename={a.filename}
        path={a.path}
        facts={[
          d.addresses.facts({ address: a.address_column, key: a.key_column }),
          c && summary.model
            ? d.addresses.coverage({
                parcels: c.parcels,
                parcelsAll: summary.model.parcels,
                sales: c.sales,
                salesAll: summary.model.sales,
              })
            : d.addresses.waiting,
        ].join(" · ")}
        actions={<SmallButton onPress={() => setChanging(true)}>{d.change}</SmallButton>}
        onRemove={() => remove.mutate("addresses")}
        undo={() => restore.mutate("addresses")}
      ></FileEntry>
    );
  }
  return (
    <AddressChooser
      projectId={projectId}
      parcels={summary.model?.parcels ?? null}
      onDone={() => setChanging(false)}
      {...(a ? { onCancel: () => setChanging(false) } : {})}
    />
  );
}

function AddressChooser({
  projectId,
  parcels,
  onDone,
  onCancel,
}: {
  projectId: string;
  parcels: number | null;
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

  if (inspect.isPending || set.isPending)
    return (
      <FileSlot>
        <Waiting
          doing={
            inspect.isPending ? d.addresses.inspecting({ file: name }) : d.addresses.importing({ file: name })
          }
          {...(inspect.isPending ? { onCancel: () => inspect.reset() } : {})}
        />
      </FileSlot>
    );
  if (!info)
    return (
      <Slot name={d.addresses.name} what={d.addresses.slot} onCancel={onCancel}>
        <PickPath
          kind="file"
          onPath={(path) => {
            setFile(path);
            inspect.mutate(path);
          }}
        />
        <Failed error={inspect.error} />
      </Slot>
    );
  const key = keyColumn ?? info.key_column;
  const address = addressColumn ?? info.address_column;
  const columns = info.columns.map((c) => [c, c] as const);
  return (
    <FileEntry
      form
      name={d.addresses.name}
      filename={info.filename}
      path={info.path}
      onRemove={() => inspect.reset()}
      removeLabel={d.cancel}
    >
      <div className="set-grid">
        <Choice label={d.addresses.keyColumn} value={key} options={columns} onChange={setKeyColumn} />
        {keyColumn === null && (
          <p className="set-note">
            {parcels !== null && info.key_matches !== null
              ? d.addresses.keyMatches({ matched: info.key_matches, parcels })
              : d.addresses.keyUnknown}
          </p>
        )}
        <Choice
          label={d.addresses.addressColumn}
          value={address}
          options={columns}
          onChange={setAddressColumn}
        />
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
          {d.bringIn}
        </Button>
      </div>
    </FileEntry>
  );
}

// ---------- Photos ----------

function PhotoSource({ projectId, summary }: { projectId: string; summary: DataSummary }) {
  const [changing, setChanging] = useState(false);
  const [folder, setFolder] = useState("");
  const set = useSetPhotos(projectId);
  const remove = useRemove(projectId);
  const restore = useRestore(projectId);
  const p = summary.photos;
  if (set.isPending)
    return (
      <FileSlot>
        <Waiting doing={d.photos.importing({ folder: folder.split(/[\\/]/).pop() ?? folder })} />
      </FileSlot>
    );
  if (p && !changing) {
    const c = summary.with_photo;
    return (
      <FileEntry
        name={d.photos.name}
        filename={p.name}
        path={p.folder}
        facts={[
          d.photos.facts({ files: p.files }),
          ...(c && summary.model
            ? [
                d.photos.coverage({
                  parcels: c.parcels,
                  parcelsAll: summary.model.parcels,
                  sales: c.sales,
                  salesAll: summary.model.sales,
                }),
              ]
            : []),
        ].join(" · ")}
        actions={<SmallButton onPress={() => setChanging(true)}>{d.change}</SmallButton>}
        onRemove={() => remove.mutate("photos")}
        undo={() => restore.mutate("photos")}
      ></FileEntry>
    );
  }
  return (
    <Slot name={d.photos.name} what={d.photos.slot} onCancel={p ? () => setChanging(false) : undefined}>
      <PickPath
        kind="folder"
        onPath={(path) => {
          setFolder(path);
          set.mutate(path, { onSuccess: () => setChanging(false) });
        }}
      />
      <Failed error={set.error} />
    </Slot>
  );
}

// ---------- Ready? ----------

function Readiness({ summary }: { summary: DataSummary }) {
  const r = summary.readiness;
  if (!summary.model || !r) return <p className="data-ready">{d.noModel}</p>;
  if (r.errors === 0 && r.warnings === 0)
    return (
      <p className="data-ready">
        <Pill v="ok" /> {d.ready({ fields: r.fields })}
      </p>
    );
  const summaryLine =
    r.errors > 0 ? d.notReady({ errors: r.errors }) : d.readyWarnings({ warnings: r.warnings });
  return (
    <Callout summary={summaryLine} tone={r.errors > 0 ? "warn" : "info"}>
      <ul className="data-issues">
        {r.issues.map((i) => (
          <li key={`${i.field}-${i.message}`}>
            <Pill v={i.severity === "error" ? "bad" : "slight"} /> {i.message}
            {i.fix && <span className="data-fix"> {d.fix({ fix: i.fix })}</span>}
          </li>
        ))}
      </ul>
    </Callout>
  );
}
