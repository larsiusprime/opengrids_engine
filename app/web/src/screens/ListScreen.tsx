/** A protest list open (SPEC §7): its accounts down the left, filtered by what's typed; the chosen account's grid on
 * the right, with a search for any other parcel. */
import { useState } from "react";
import { Input, ListBox, ListBoxItem, SearchField } from "react-aria-components";
import type { DataSummary } from "../api/data";
import { useList } from "../api/lists";
import { Waiting } from "../components/Waiting";
import { useModelGroup } from "../lib/groups";
import { inProject } from "../lib/route";
import { t } from "../wording";
import { FindParcel, ParcelGrid } from "./Grid";
import { byIdOnly } from "./ProjectHome";

const l = t.lists;

export function ListScreen({
  projectId,
  summary,
  listId,
  group,
  parcel,
  onRows,
}: {
  projectId: string;
  summary: DataSummary;
  listId: string;
  group: string | undefined;
  parcel: string | undefined;
  onRows: () => void;
}) {
  const list = useList(projectId, listId);
  const [q, setQ] = useState("");
  const [home] = useModelGroup(projectId, summary);
  if (!list.data) return <Waiting doing={t.project.opening} />;
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = list.data.accounts.filter((a) =>
    words.every((w) => a.key.toLowerCase().includes(w) || (a.address ?? "").toLowerCase().includes(w)),
  );
  const at = group && parcel ? `${group}/${parcel}` : null;
  const findIn = group ?? home;
  const open = (g: string, key: string) =>
    inProject(projectId, { kind: "list", list: listId, group: g, key });
  const missing = list.data.missing;
  return (
    <div className="list-split">
      <aside className="panel list-side" aria-label={list.data.list.name}>
        <div className="list-side-head">
          <b>{list.data.list.name}</b>
          <span className="grid-muted">{l.count({ n: list.data.accounts.length })}</span>
          <SearchField className="field list-filter" value={q} onChange={setQ} aria-label={l.filter}>
            <Input placeholder={l.filter} />
          </SearchField>
        </div>
        {shown.length === 0 ? (
          <p className="data-note list-none">{l.noneMatch}</p>
        ) : (
          <ListBox
            className="list-accounts"
            aria-label={list.data.list.name}
            selectionMode="single"
            selectedKeys={at ? [at] : []}
            onAction={(k) => {
              const [g, ...rest] = String(k).split("/");
              if (g) open(g, rest.join("/"));
            }}
          >
            {shown.map((a) => (
              <ListBoxItem
                key={`${a.group}/${a.key}`}
                id={`${a.group}/${a.key}`}
                className="list-account"
                textValue={a.address ?? a.key}
              >
                <span className="list-addr">{a.address ?? a.key}</span>
                <span className="grid-muted">{t.grid.id({ key: a.key })}</span>
                {a.edited && <span className="grid-tag list-edited">{t.lists.edited}</span>}
              </ListBoxItem>
            ))}
          </ListBox>
        )}
        {missing.length > 0 && (
          <p className="data-note list-missing">
            {l.missing({
              n: missing.length,
              ids: missing.slice(0, 5).join(", ") + (missing.length > 5 ? ", …" : ""),
            })}
          </p>
        )}
      </aside>
      <section className="panel list-main">
        {group && parcel ? (
          <ParcelGrid
            key={`${group}/${parcel}`}
            projectId={projectId}
            group={group}
            parcel={parcel}
            onRows={onRows}
            tools={
              <FindParcel
                projectId={projectId}
                group={group}
                byIdOnly={byIdOnly(summary, group)}
                size="bar"
                onChoose={(key) => open(group, key)}
              />
            }
          />
        ) : (
          <div className="list-pick">
            <p className="grid-muted">{l.pick}</p>
            {findIn && (
              <FindParcel
                projectId={projectId}
                group={findIn}
                byIdOnly={byIdOnly(summary, findIn)}
                size="bar"
                onChoose={(key) => open(findIn, key)}
              />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
