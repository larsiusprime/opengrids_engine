/** A parcel's grid (SPEC §6): find a parcel in a model group by its address or ID (D12), then its grid: the subject
 * and its comps, each adjustment in the rows the user grouped (G4), and the comps' adjusted range beside the model's
 * value. Present shows the same grid across the window, in larger type. Values are shown as the model has them (D15). */
import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  Heading,
  Input,
  Label,
  Modal,
  ModalOverlay,
  SearchField,
} from "react-aria-components";
import { type Grid, type GridGroup, type GridRow, useFind, useFindNow, useGrid } from "../api/grids";
import { SmallButton } from "../components/Buttons";
import { Waiting } from "../components/Waiting";
import { fieldValue, money, num, signedWhole } from "../lib/format";
import { rememberParcel } from "../lib/recent";
import { say, t } from "../wording";

const g = t.grid;
const CURRENCY = "USD";

// ---------- G2. Find a parcel ----------

/** A search for a parcel: "big", the project's home question, its matches in a table under it; "bar", a small box
 * over a grid, its matches dropped down under it. Enter opens the first match. */
export function FindParcel({
  projectId,
  group,
  byIdOnly,
  onChoose,
  size = "big",
}: {
  projectId: string;
  group: string;
  byIdOnly: boolean;
  onChoose: (key: string) => void;
  size?: "big" | "bar";
}) {
  const [q, setQ] = useState("");
  const found = useFind(projectId, group, q);
  const list = q.trim() ? found.data : undefined;
  const findNow = useFindNow(projectId, group);
  const choose = (key: string) => {
    setQ("");
    onChoose(key);
  };
  const big = size === "big";
  return (
    <div className={big ? "grid-find" : "find-bar"}>
      <SearchField
        className={big ? "field grid-search" : "field find-bar-field"}
        value={q}
        onChange={setQ}
        onSubmit={async () => {
          // Enter opens the first match, as soon as the matches for what's typed are in.
          if (!q.trim()) return;
          const first = (await findNow(q)).matches[0];
          if (first) choose(first.key);
        }}
        autoFocus={big}
      >
        <Label className={big ? "field-label" : "visually-hidden"}>{big ? g.find : t.find.any}</Label>
        <Input placeholder={big ? (byIdOnly ? g.findHintId : g.findHint) : t.find.any} />
      </SearchField>
      {found.error && <p className="error">{found.error.message}</p>}
      {list && (
        <div className={big ? "find-matches" : "find-drop"}>
          {list.total === 0 ? (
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
                  {(big ? list.matches : list.matches.slice(0, 8)).map((m) => (
                    <tr key={m.key}>
                      <td>
                        <Button className="grid-pick" onPress={() => choose(m.key)}>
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
          )}
        </div>
      )}
    </div>
  );
}

// ---------- G3. The grid ----------

/** "101 Drake Ct #1018 · neighborhood 1001" */
function Title({ grid }: { grid: Grid }) {
  return (
    <>
      {grid.subject.address ?? grid.subject.key}{" "}
      <span className="grid-muted">
        {grid.neighborhood
          ? g.idInHood({ key: grid.subject.key, n: grid.neighborhood })
          : g.id({ key: grid.subject.key })}
      </span>
    </>
  );
}

/** The comps' adjusted range and the model's value. */
function Sum({ grid }: { grid: Grid }) {
  return (
    <div className="grid-sum">
      {grid.lowest !== null && grid.highest !== null && (
        <div className="grid-sum-item">
          <span className="grid-muted">{g.range({ n: grid.comps.length })}</span>
          <b>{g.rangeValue({ low: money(grid.lowest, CURRENCY), high: money(grid.highest, CURRENCY) })}</b>
        </div>
      )}
      <div className="grid-sum-item">
        <span className="grid-muted">{g.modelValue}</span>
        <b>{grid.model_value === null ? g.noModelValue : money(grid.model_value, CURRENCY)}</b>
      </div>
    </div>
  );
}

export function ParcelGrid({
  projectId,
  group,
  parcel,
  onRows,
  tools,
}: {
  projectId: string;
  group: string;
  parcel: string;
  onRows: () => void;
  /** More in the title bar, before Rows… (an Any parcel search). */
  tools?: React.ReactNode;
}) {
  const grid = useGrid(projectId, group, parcel);
  const d = grid.data;
  useEffect(() => {
    if (d)
      rememberParcel(projectId, {
        group,
        key: d.subject.key,
        address: d.subject.address,
        neighborhood: d.neighborhood,
        value: d.model_value,
      });
  }, [d, projectId, group]);
  return (
    <div className="grid-view">
      <header className="grid-title">
        <h2>{d ? <Title grid={d} /> : parcel}</h2>
        <span className="wiz-grow" />
        {tools}
        <SmallButton onPress={onRows}>{g.rows}</SmallButton>
      </header>
      {grid.isPending ? (
        <Waiting doing={g.making({ name: parcel })} />
      ) : !d ? (
        <p className="error">{grid.error?.message}</p>
      ) : (
        <>
          {d.comps.length === 0 ? <p>{g.noComps}</p> : <GridTable projectId={projectId} grid={d} />}
          {!d.time_adjusted && <p className="data-note">{g.asSold}</p>}
          <Sum grid={d} />
        </>
      )}
    </div>
  );
}

/** Present: the grid alone across the window, for the homeowner and the board; Esc leaves. */
export function Present({
  projectId,
  group,
  parcel,
  onClose,
}: {
  projectId: string;
  group: string;
  parcel: string;
  onClose: () => void;
}) {
  const grid = useGrid(projectId, group, parcel);
  const d = grid.data;
  return (
    <ModalOverlay className="present-overlay" isOpen isDismissable onOpenChange={(o) => !o && onClose()}>
      <Modal className="present">
        <Dialog className="present-body" aria-label={t.present.label({ name: d?.subject.address ?? parcel })}>
          <header className="present-title">
            <Heading slot="title">{d ? <Title grid={d} /> : parcel}</Heading>
            <span className="wiz-grow" />
            <Button className="button button-small" onPress={onClose}>
              {t.present.leave}
            </Button>
          </header>
          {grid.isPending ? (
            <Waiting doing={g.making({ name: parcel })} />
          ) : !d ? (
            <p className="error">{grid.error?.message}</p>
          ) : (
            <>
              {d.comps.length === 0 ? <p>{g.noComps}</p> : <GridTable projectId={projectId} grid={d} />}
              {!d.time_adjusted && <p className="data-note">{g.asSold}</p>}
              <div className="present-sum">
                <Sum grid={d} />
              </div>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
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
