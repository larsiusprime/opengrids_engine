/** The Grid tab (SPEC §6): in one of the project's model groups (D12), find a parcel by its address or ID, then its
 * grid: the subject and its comps, each adjustment in the rows the user grouped (G4), and the comps' adjusted range
 * beside the model's value. Values are shown as the model has them (D15). */
import { useState } from "react";
import { Button, Input, Label, SearchField } from "react-aria-components";
import type { DataSummary } from "../api/data";
import { type Grid, type GridGroup, type GridRow, useFind, useFindNow, useGrid } from "../api/grids";
import { SmallButton } from "../components/Buttons";
import { Choice } from "../components/Form";
import { Waiting } from "../components/Waiting";
import { fieldValue, money, num, signedWhole } from "../lib/format";
import { useModelGroup } from "../lib/groups";
import { say, t } from "../wording";
import type { Key as StepKey } from "./DataWizard";

const g = t.grid;
const CURRENCY = "USD";

export function GridTab({
  projectId,
  summary,
  toData,
}: {
  projectId: string;
  summary: DataSummary;
  toData: (step?: StepKey) => void;
}) {
  const [group, setGroup] = useModelGroup(projectId, summary);
  const current = summary.groups.find((x) => x.model.model_group === group);
  if (!group || !current)
    return (
      <div className="grid-tab">
        <p>{g.needModel}</p>
        <Button className="button button-primary" onPress={() => toData()}>
          {g.toData}
        </Button>
      </div>
    );
  return (
    <div className="grid-tab">
      {summary.groups.length > 1 && (
        <div className="grid-group">
          <Choice
            label={g.group}
            value={group}
            options={summary.groups.map((x) => [x.model.model_group, x.model.group_label] as const)}
            onChange={setGroup}
          />
        </div>
      )}
      <InGroup
        key={group}
        projectId={projectId}
        group={group}
        byIdOnly={!current.with_address?.parcels}
        onRows={() => toData("rows")}
      />
    </div>
  );
}

/** One model group's search and grid. The parcel open is kept for the session, per group. */
function InGroup({
  projectId,
  group,
  byIdOnly,
  onRows,
}: {
  projectId: string;
  group: string;
  byIdOnly: boolean;
  onRows: () => void;
}) {
  const store = `oakshield.grid.parcel.${projectId}.${group}`;
  const [parcel, setParcel] = useState<string | null>(() => sessionStorage.getItem(store));
  const choose = (key: string | null) => {
    if (key) sessionStorage.setItem(store, key);
    else sessionStorage.removeItem(store);
    setParcel(key);
  };
  return parcel === null ? (
    <FindParcel projectId={projectId} group={group} byIdOnly={byIdOnly} onChoose={choose} />
  ) : (
    <ParcelGrid
      projectId={projectId}
      group={group}
      parcel={parcel}
      onChange={() => choose(null)}
      onRows={onRows}
    />
  );
}

// ---------- G2. Find a parcel ----------

function FindParcel({
  projectId,
  group,
  byIdOnly,
  onChoose,
}: {
  projectId: string;
  group: string;
  byIdOnly: boolean;
  onChoose: (key: string) => void;
}) {
  const [q, setQ] = useState("");
  const found = useFind(projectId, group, q);
  const list = q.trim() ? found.data : undefined;
  const findNow = useFindNow(projectId, group);
  return (
    <div className="grid-find">
      <SearchField
        className="field grid-search"
        value={q}
        onChange={setQ}
        onSubmit={async () => {
          // Enter opens the first match, as soon as the matches for what's typed are in.
          if (!q.trim()) return;
          const first = (await findNow(q)).matches[0];
          if (first) onChoose(first.key);
        }}
        autoFocus
      >
        <Label className="field-label">{g.find}</Label>
        <Input placeholder={byIdOnly ? g.findHintId : g.findHint} />
      </SearchField>
      {found.error && <p className="error">{found.error.message}</p>}
      {list &&
        (list.total === 0 ? (
          <p className="data-note">{g.none({ q: q.trim() })}</p>
        ) : (
          <>
            <p className="data-note" aria-live="polite">
              {list.total > list.matches.length
                ? g.matchesSome({ total: list.total, q: q.trim(), n: list.matches.length })
                : g.matches({ total: list.total, q: q.trim() })}
            </p>
            <table className="tbl grid-matches">
              <thead>
                <tr>
                  <th>{g.address}</th>
                  <th>{g.parcel}</th>
                  <th>{g.neighborhood}</th>
                  <th className="num">{g.value}</th>
                </tr>
              </thead>
              <tbody>
                {list.matches.map((m) => (
                  <tr key={m.key}>
                    <td>
                      <Button className="grid-pick" onPress={() => onChoose(m.key)}>
                        {m.address ?? <span className="grid-muted">{g.noAddress}</span>}
                      </Button>
                    </td>
                    <td>{m.key}</td>
                    <td>{m.neighborhood ?? g.missing}</td>
                    <td className="num">{money(m.value, CURRENCY)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ))}
    </div>
  );
}

// ---------- G3. The grid ----------

function ParcelGrid({
  projectId,
  group,
  parcel,
  onChange,
  onRows,
}: {
  projectId: string;
  group: string;
  parcel: string;
  onChange: () => void;
  onRows: () => void;
}) {
  const grid = useGrid(projectId, group, parcel);
  if (grid.isPending) return <Waiting doing={g.making({ name: parcel })} />;
  if (grid.error || !grid.data)
    return (
      <div className="grid-find">
        <p className="error">{grid.error?.message}</p>
        <SmallButton onPress={onChange}>{g.change}</SmallButton>
      </div>
    );
  const d = grid.data;
  return (
    <div className="grid-view">
      <header className="grid-title">
        <h2>
          {d.subject.address ?? d.subject.key}{" "}
          <span className="grid-muted">
            {d.neighborhood
              ? g.idInHood({ key: d.subject.key, n: d.neighborhood })
              : g.id({ key: d.subject.key })}
          </span>
        </h2>
        <span className="wiz-grow" />
        <SmallButton onPress={onRows}>{g.rows}</SmallButton>
        <SmallButton onPress={onChange}>{g.change}</SmallButton>
      </header>
      {d.comps.length === 0 ? <p>{g.noComps}</p> : <GridTable projectId={projectId} grid={d} />}
      {!d.time_adjusted && <p className="data-note">{g.asSold}</p>}
      <div className="grid-sum">
        {d.lowest !== null && d.highest !== null && (
          <div className="grid-sum-item">
            <span className="grid-muted">{g.range({ n: d.comps.length })}</span>
            <b>{g.rangeValue({ low: money(d.lowest, CURRENCY), high: money(d.highest, CURRENCY) })}</b>
          </div>
        )}
        <div className="grid-sum-item">
          <span className="grid-muted">{g.modelValue}</span>
          <b>{d.model_value === null ? g.noModelValue : money(d.model_value, CURRENCY)}</b>
        </div>
      </div>
    </div>
  );
}

/** An adjustment: whole dollars with its sign, coloured. */
function adjustment(v: number) {
  const r = Math.round(v);
  return <span className={r === 0 ? "adj-zero" : r > 0 ? "adj-up" : "adj-down"}>{signedWhole(r)}</span>;
}

function GridTable({ projectId, grid }: { projectId: string; grid: Grid }) {
  const comps = grid.comps;
  const photo = (key: string, has: boolean) =>
    has ? (
      <img src={`/api/projects/${projectId}/photos/${encodeURIComponent(key)}`} alt="" />
    ) : (
      <span className="grid-nophoto">{g.noPhoto}</span>
    );
  const line = (label: string, cells: React.ReactNode[], className?: string) => (
    <tr className={className}>
      <th scope="row">{label}</th>
      <td className="grid-subj" />
      {cells.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a comp's column, in the grid's order
        <td key={i}>{c}</td>
      ))}
    </tr>
  );
  return (
    <div className="grid-scroll">
      <table className="grid">
        <thead>
          <tr className="grid-photos">
            <td />
            <td className="grid-subj">{photo(grid.subject.key, grid.subject.photo)}</td>
            {comps.map((c) => (
              <td key={c.key}>{photo(c.key, c.photo)}</td>
            ))}
          </tr>
          <tr className="grid-who">
            <td />
            <th scope="col" className="grid-subj">
              <b>{g.subject}</b>
              <br />
              {grid.subject.address ?? g.noAddress}
              <br />
              <span className="grid-muted">{g.id({ key: grid.subject.key })}</span>
            </th>
            {comps.map((c, i) => (
              <th scope="col" key={c.key}>
                <b>{g.comp({ n: i + 1 })}</b>
                <br />
                {c.address ?? g.noAddress}
                <br />
                <span className="grid-muted">{g.id({ key: c.key })}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {line(
            g.distance,
            comps.map((c) =>
              c.distance_miles === null ? g.missing : g.miles({ miles: num(c.distance_miles, 2) }),
            ),
          )}
          {line(
            g.sold,
            comps.map((c) => c.sale_date ?? g.missing),
          )}
          {line(
            g.salePrice,
            comps.map((c) => money(c.sale_price, CURRENCY)),
          )}
          {grid.time_adjusted &&
            line(
              g.timeAdj,
              comps.map((c) =>
                c.sale_price_time_adj === null || c.sale_price === null
                  ? g.missing
                  : adjustment(c.sale_price_time_adj - c.sale_price),
              ),
            )}
          {grid.time_adjusted &&
            line(
              g.timePrice,
              comps.map((c) => <b key={c.key}>{money(c.sale_price_time_adj, CURRENCY)}</b>),
              "grid-strong",
            )}
        </tbody>
        {grid.groups.map((group) => (
          <GroupRows key={say.grid.groups(group)} group={group} />
        ))}
        <tfoot>
          {line(
            g.net,
            comps.map((c) => adjustment(c.total_adjustment)),
            "grid-net",
          )}
          {line(
            g.adjusted,
            comps.map((c) => <b key={c.key}>{money(c.adjusted_price, CURRENCY)}</b>),
            "grid-adjusted",
          )}
        </tfoot>
      </table>
    </div>
  );
}

function FieldRow({ row, className }: { row: GridRow; className?: string }) {
  return (
    <tr className={className}>
      <th scope="row">{say.fields.names(row.field)}</th>
      <td className="grid-subj">{fieldValue(row.subject)}</td>
      {row.values.map((v, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a comp's column, in the grid's order
        <td key={i}>
          <span className="grid-val">{fieldValue(v)}</span> {adjustment(row.adjustments[i] ?? 0)}
        </td>
      ))}
    </tr>
  );
}

/** A group: its fields one row each, or one row of their summed adjustments that opens to show each, the largest
 * first. */
function GroupRows({ group }: { group: GridGroup }) {
  const [open, setOpen] = useState(false);
  const biggest = (r: GridRow) => Math.max(...r.adjustments.map(Math.abs));
  const rows = group.each ? group.rows : [...group.rows].sort((a, b) => biggest(b) - biggest(a));
  return (
    <tbody>
      <tr className="grid-sec">
        <th colSpan={2 + group.totals.length} scope="rowgroup">
          {say.grid.groups(group)}
        </th>
      </tr>
      {group.each ? (
        rows.map((r) => <FieldRow key={r.field} row={r} />)
      ) : (
        <>
          <tr className="grid-together">
            <th scope="row">
              <Button className="grid-open" aria-expanded={open} onPress={() => setOpen(!open)}>
                <span aria-hidden="true">{open ? "▾" : "▸"}</span> {g.together({ n: group.rows.length })}
              </Button>
            </th>
            <td className="grid-subj" />
            {group.totals.map((v, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a comp's column, in the grid's order
              <td key={i}>{adjustment(v)}</td>
            ))}
          </tr>
          {open && rows.map((r) => <FieldRow key={r.field} row={r} className="grid-inner" />)}
        </>
      )}
    </tbody>
  );
}
