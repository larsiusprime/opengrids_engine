/** A project's home (SPEC §6, §7): with protest lists, the lists, each opened to its accounts; without, the big
 * question "Which parcel?" and the parcels opened lately. Either way a protest list can be added, and any parcel
 * found. */
import { Ellipsis, Pencil, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  Heading,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
} from "react-aria-components";
import type { DataSummary } from "../api/data";
import {
  type ListEntry,
  useAddList,
  useInspectList,
  useLists,
  useRemoveList,
  useRenameList,
  useRestoreList,
} from "../api/lists";
import { Choice, Field } from "../components/Form";
import { PickPath } from "../components/PickPath";
import { Waiting } from "../components/Waiting";
import { money } from "../lib/format";
import { useModelGroup } from "../lib/groups";
import { forgetParcels, recentParcels } from "../lib/recent";
import { inProject } from "../lib/route";
import { offerUndo } from "../lib/undo";
import { t } from "../wording";
import { FindParcel } from "./Grid";

const l = t.lists;
const f = t.find;

/** Whether a group's parcels can be found by address, or only by ID. */
export function byIdOnly(summary: DataSummary, group: string) {
  return !summary.groups.find((x) => x.model.model_group === group)?.with_address?.parcels;
}

export function ProjectHome({ projectId, summary }: { projectId: string; summary: DataSummary }) {
  const lists = useLists(projectId);
  const [adding, setAdding] = useState(false);
  if (!lists.data) return <Waiting doing={t.project.opening} />;
  const add = (
    <Button className="button button-primary" onPress={() => setAdding(true)}>
      <Upload aria-hidden="true" size="1em" />
      {l.add}
    </Button>
  );
  return (
    <>
      {lists.data.length ? (
        <ListsPage projectId={projectId} summary={summary} lists={lists.data} add={add} />
      ) : (
        <FindPage projectId={projectId} summary={summary} add={add} />
      )}
      <AddList projectId={projectId} isOpen={adding} onClose={() => setAdding(false)} />
    </>
  );
}

/** The model group to find in, when there's more than one. */
function GroupChoice({
  summary,
  group,
  setGroup,
}: {
  summary: DataSummary;
  group: string;
  setGroup: (g: string) => void;
}) {
  if (summary.groups.length < 2) return null;
  return (
    <Choice
      label={t.grid.group}
      value={group}
      options={summary.groups.map((x) => [x.model.model_group, x.model.group_label] as const)}
      onChange={setGroup}
    />
  );
}

// ---------- No lists: which parcel? ----------

function FindPage({
  projectId,
  summary,
  add,
}: {
  projectId: string;
  summary: DataSummary;
  add: React.ReactNode;
}) {
  const [group, setGroup] = useModelGroup(projectId, summary);
  const [recent, setRecent] = useState(() => recentParcels(projectId));
  if (!group) return null;
  return (
    <section className="panel home-sheet find-page" aria-labelledby="find-title">
      <div className="find-hero">
        <h2 id="find-title">{f.title}</h2>
        <FindParcel
          projectId={projectId}
          group={group}
          byIdOnly={byIdOnly(summary, group)}
          onChoose={(key) => inProject(projectId, { kind: "parcel", group, key })}
        />
        <GroupChoice summary={summary} group={group} setGroup={setGroup} />
      </div>
      {recent.length > 0 && (
        <div className="find-recent">
          <div className="find-recent-head">
            <h3>{f.recent}</h3>
            <Button
              className="button button-small"
              onPress={() => {
                forgetParcels(projectId);
                setRecent([]);
              }}
            >
              {f.clear}
            </Button>
          </div>
          <table className="tbl find-recent-table">
            <tbody>
              {recent.map((r) => (
                <tr key={`${r.group}/${r.key}`}>
                  <td>
                    <Button
                      className="grid-pick"
                      onPress={() => inProject(projectId, { kind: "parcel", group: r.group, key: r.key })}
                    >
                      {r.address ?? r.key}
                    </Button>{" "}
                    <span className="grid-muted">{t.grid.id({ key: r.key })}</span>
                  </td>
                  <td className="grid-muted">{r.neighborhood ?? ""}</td>
                  <td className="num">{money(r.value, "USD")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="find-add">{add}</div>
    </section>
  );
}

// ---------- The lists ----------

function ListsPage({
  projectId,
  summary,
  lists,
  add,
}: {
  projectId: string;
  summary: DataSummary;
  lists: ListEntry[];
  add: React.ReactNode;
}) {
  const [group, setGroup] = useModelGroup(projectId, summary);
  return (
    <section className="panel home-sheet lists-page" aria-labelledby="lists-title">
      <header className="lists-head">
        <h2 id="lists-title">{l.title}</h2>
        <span className="wiz-grow" />
        {group && (
          <>
            <GroupChoice summary={summary} group={group} setGroup={setGroup} />
            <FindParcel
              projectId={projectId}
              group={group}
              byIdOnly={byIdOnly(summary, group)}
              size="bar"
              onChoose={(key) => inProject(projectId, { kind: "parcel", group, key })}
            />
          </>
        )}
        {add}
      </header>
      <table className="tbl lists-table">
        <thead>
          <tr>
            <th>{l.list}</th>
            <th className="num">{l.accounts}</th>
            <th>{l.added}</th>
            <th>
              <span className="visually-hidden">{l.open}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lists.map((x) => (
            <ListRow key={x.id} projectId={projectId} entry={x} />
          ))}
        </tbody>
      </table>
      <p className="data-note">{l.about}</p>
    </section>
  );
}

function ListRow({ projectId, entry }: { projectId: string; entry: ListEntry }) {
  const [renaming, setRenaming] = useState(false);
  const remove = useRemoveList(projectId);
  const restore = useRestoreList(projectId);
  return (
    <tr>
      <td>
        <b>{entry.name}</b>
        <div className="grid-muted lists-file">{entry.filename}</div>
      </td>
      <td className="num">{entry.accounts.toLocaleString()}</td>
      <td className="grid-muted">{entry.added}</td>
      <td className="lists-buttons">
        <Button
          className="button button-small"
          onPress={() => inProject(projectId, { kind: "list", list: entry.id })}
        >
          {l.open}
        </Button>
        <MenuTrigger>
          <Button className="button button-small" aria-label={l.more({ name: entry.name })}>
            <Ellipsis aria-hidden="true" size="1em" />
          </Button>
          <Popover className="popover" placement="bottom end">
            <Menu
              className="menu"
              onAction={(k) => {
                if (k === "rename") setRenaming(true);
                else
                  remove.mutate(entry.id, {
                    onSuccess: () =>
                      offerUndo(l.removed({ name: entry.name }), () => restore.mutate(entry.id)),
                  });
              }}
            >
              <MenuItem id="rename" className="menu-item" textValue={l.rename}>
                <Pencil aria-hidden="true" size="1em" /> {l.rename}
              </MenuItem>
              <MenuItem id="remove" className="menu-item" textValue={l.remove}>
                <Trash2 aria-hidden="true" size="1em" /> {l.remove}
              </MenuItem>
            </Menu>
          </Popover>
        </MenuTrigger>
        <Rename projectId={projectId} entry={entry} isOpen={renaming} onClose={() => setRenaming(false)} />
      </td>
    </tr>
  );
}

function Rename({
  projectId,
  entry,
  isOpen,
  onClose,
}: {
  projectId: string;
  entry: ListEntry;
  isOpen: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(entry.name);
  const rename = useRenameList(projectId);
  return (
    <ModalOverlay
      className="modal-overlay"
      isDismissable
      isOpen={isOpen}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal className="modal">
        <Dialog className="modal-body">
          <Heading slot="title" className="modal-title">
            {l.renameTitle({ name: entry.name })}
          </Heading>
          <div>
            <Field label={l.name} value={name} onChange={setName} width="long" autoFocus />
            {rename.error && <p className="error">{rename.error.message}</p>}
          </div>
          <div className="form-actions">
            <Button
              className="button button-primary"
              isDisabled={!name.trim() || rename.isPending}
              onPress={() => rename.mutate({ id: entry.id, name: name.trim() }, { onSuccess: onClose })}
            >
              {l.save}
            </Button>
            <Button className="button" onPress={onClose}>
              {l.cancel}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

// ---------- Add a protest list ----------

/** Choose the agent's file; OAK Shield finds the column of account IDs (the one matching the most parcels), and the
 * user names the list. */
function AddList({
  projectId,
  isOpen,
  onClose,
}: {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  return (
    <ModalOverlay
      className="modal-overlay"
      isDismissable
      isOpen={isOpen}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal className="modal add-list-modal">
        <Dialog className="modal-body">
          <Heading slot="title" className="modal-title">
            {l.addTitle}
          </Heading>
          <AddListBody projectId={projectId} onClose={onClose} />
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function AddListBody({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const inspect = useInspectList(projectId);
  const add = useAddList(projectId);
  const [name, setName] = useState("");
  const [column, setColumn] = useState<string | null>(null);
  const file = inspect.data;
  const pick = (path: string) => {
    add.reset();
    inspect.mutate(path, {
      onSuccess: (info) => {
        setColumn(info.key_column);
        setName(info.filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
      },
    });
  };
  return (
    <>
      <div className="add-list">
        <PickPath kind="file" label={file ? t.data.change : l.chooseFile} onPath={pick} />
        {inspect.isPending && <Waiting doing={l.reading({ name: "…" })} />}
        {inspect.error && <p className="error">{inspect.error.message}</p>}
        {file && (
          <>
            <p>
              <b className="mono">{file.filename}</b>{" "}
              <span className="grid-muted">{l.rows({ rows: file.rows })}</span>
            </p>
            <Field label={l.name} value={name} onChange={setName} width="long" />
            <Choice
              label={l.column}
              value={column}
              options={file.columns.map((c) => [c, c] as const)}
              onChange={setColumn}
            />
            {column === file.key_column && file.matches > 0 ? (
              <p className="data-note">{l.matches({ matches: file.matches })}</p>
            ) : (
              column === file.key_column && (
                <p className="data-note">{l.noMatches({ column: column ?? "" })}</p>
              )
            )}
            {add.error && <p className="error">{add.error.message}</p>}
          </>
        )}
      </div>
      <div className="form-actions">
        <Button
          className="button button-primary"
          isDisabled={!file || !column || !name.trim() || add.isPending}
          onPress={() =>
            file &&
            column &&
            add.mutate(
              { path: file.path, name: name.trim(), key_column: column },
              {
                onSuccess: (entry) => {
                  onClose();
                  inProject(projectId, { kind: "list", list: entry.id });
                },
              },
            )
          }
        >
          {l.bringIn}
        </Button>
        <Button className="button" onPress={onClose}>
          {l.cancel}
        </Button>
      </div>
    </>
  );
}
