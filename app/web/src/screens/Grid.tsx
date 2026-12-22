/** A parcel's grid (SPEC §6): find a parcel in a model group by its address or ID (D12), then its grid: the subject
 * and its comps, each adjustment in the rows the user grouped (G4), and the comps' adjusted range beside the model's
 * value. Present shows the same grid across the window, in larger type. Values are shown as the model has them (D15). */
import { ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { MoreMenu, SmallButton } from "../components/Buttons";
import { ModalWindow } from "../components/ModalWindow";
import { TipOn } from "../components/Tip";
import { Waiting } from "../components/Waiting";
import { fieldValue, money, num, signedMoney } from "../lib/format";
import { rememberParcel } from "../lib/recent";
import { say, t } from "../wording";
import { type Action, Edited, searchTip, useEdit } from "./Defend";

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
              <table className="tbl house grid-matches">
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

/** "101 Drake Ct #1018 · neighborhood 1001"; with `search`, how the comps were found on hover. */
function Title({ grid, search = false }: { grid: Grid; search?: boolean }) {
  const where = grid.neighborhood
    ? g.idInHood({ key: grid.subject.key, n: grid.neighborhood })
    : g.id({ key: grid.subject.key });
  return (
    <>
      {grid.subject.address ?? grid.subject.key}{" "}
      {search ? (
        <TipOn text={searchTip(grid.search)} className="tip-target grid-muted">
          <span className="rules-hint">{where}</span>
        </TipOn>
      ) : (
        <span className="grid-muted">{where}</span>
      )}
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
  if (d) return <Ready projectId={projectId} group={group} grid={d} onRows={onRows} tools={tools} />;
  return (
    <div className="grid-view">
      <header className="grid-title">
        <h2>{parcel}</h2>
        <span className="wiz-grow" />
        {tools}
        <SmallButton onPress={onRows}>{g.rows}</SmallButton>
      </header>
      {grid.isPending ? (
        <Waiting doing={g.making({ name: parcel })} />
      ) : (
        <p className="error">{grid.error?.message}</p>
      )}
    </div>
  );
}

/** A grid to prepare: its comps can be swapped, moved, removed, and the owner's added (D21). */
function Ready({
  projectId,
  group,
  grid,
  onRows,
  tools,
}: {
  projectId: string;
  group: string;
  grid: Grid;
  onRows: () => void;
  tools?: React.ReactNode;
}) {
  const edit = useEdit(projectId, group, grid);
  return (
    <div className="grid-view">
      <header className="grid-title">
        <h2>
          <Title grid={grid} search />
        </h2>
        <span className="wiz-grow" />
        {tools}
        <SmallButton onPress={edit.openOwner}>{t.defend.ownerComp}</SmallButton>
        <SmallButton onPress={onRows}>{g.rows}</SmallButton>
      </header>
      {grid.edited && <Edited grid={grid} onReset={edit.reset} />}
      {edit.error && <p className="error">{edit.error.message}</p>}
      {grid.comps.length === 0 ? (
        <p>{g.noComps}</p>
      ) : (
        <GridTable projectId={projectId} grid={grid} onAct={edit.act} />
      )}
      {!grid.time_adjusted && <p className="data-note">{g.asSold}</p>}
      <Sum grid={grid} />
      {edit.dialogs}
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

/** An adjustment: whole dollars with its sign and the currency's symbol, coloured. */
function adjustment(v: number) {
  const r = Math.round(v);
  return (
    <span className={r === 0 ? "adj-zero" : r > 0 ? "adj-up" : "adj-down"}>{signedMoney(r, CURRENCY)}</span>
  );
}

/** A square button that shows or hides what's under it: its chevron points down when open. */
function Fold({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <Button className="tool-button grid-fold" aria-expanded={open} aria-label={label} onPress={onToggle}>
      <ChevronRight aria-hidden="true" size="1em" className="disclose-icon" />
    </Button>
  );
}

/** What the grid shows and hides: a field's adjustment line, a group field by field. Kept for the grid's life. */
type Shown = {
  hidden: Set<string>;
  toggleAdj: (field: string) => void;
  folded: Set<string>;
  toggleGroup: (name: string) => void;
};

function useShown(): Shown {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const flip = (set: Set<string>, k: string) => {
    const next = new Set(set);
    if (!next.delete(k)) next.add(k);
    return next;
  };
  return {
    hidden,
    toggleAdj: (f) => setHidden((h) => flip(h, f)),
    folded,
    toggleGroup: (n) => setFolded((f) => flip(f, n)),
  };
}

function GridTable({
  projectId,
  grid,
  onAct,
}: {
  projectId: string;
  grid: Grid;
  /** A comp's ⋯ menu: swap, move, remove. None in Present. */
  onAct?: (i: number, a: Action) => void;
}) {
  const comps = grid.comps;
  const e = t.defend;
  const shown = useShown();
  // The names row stays at the top as the grid scrolls, and the price lines stay under it: they sit as far down as
  // the names row is tall.
  const head = useRef<HTMLTableRowElement>(null);
  const [headH, setHeadH] = useState(0);
  useLayoutEffect(() => {
    const row = head.current;
    if (!row) return;
    const measure = () => setHeadH(row.getBoundingClientRect().height);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(row);
    return () => watch.disconnect();
  }, []);
  // The lines above the groups, striped in turn (a field and its adjustment share a stripe: FieldRow).
  const tops = [g.distance, g.sold, g.salePrice, ...(grid.time_adjusted ? [g.timeAdj, g.timePrice] : [])];
  const band = (label: string) => (tops.indexOf(label) % 2 === 1 ? "grid-band" : undefined);
  const menu = (i: number): (readonly [Action, string])[] => [
    ["swap", e.swap],
    ...(i > 0 ? [["left", e.left] as const] : []),
    ...(i < comps.length - 1 ? [["right", e.right] as const] : []),
    ["remove", e.remove],
  ];
  const [big, setBig] = useState<{ key: string; name: string } | null>(null);
  const src = (key: string) => `/api/projects/${projectId}/photos/${encodeURIComponent(key)}`;
  const photo = (key: string, has: boolean, name: string) =>
    has ? (
      <Button className="grid-photo" aria-label={g.photoOf({ name })} onPress={() => setBig({ key, name })}>
        <img src={src(key)} alt="" />
      </Button>
    ) : (
      <span className="grid-nophoto">{g.noPhoto}</span>
    );
  const subjName = grid.subject.address ?? g.id({ key: grid.subject.key });
  const owners = comps.map((c) => c.by === "owner");
  const line = (label: string, cells: React.ReactNode[], className?: string) => (
    <tr className={[className, band(label)].filter(Boolean).join(" ") || undefined}>
      <th scope="row">{label}</th>
      <td className="grid-subj" />
      {cells.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a comp's column, in the grid's order
        <td key={i} className={owners[i] ? "grid-owner" : undefined}>
          {c}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="grid-scroll">
      <table className="grid" style={{ "--grid-head": `${headH}px` } as React.CSSProperties}>
        <colgroup>
          <col className="grid-label-col" />
          <col span={comps.length + 1} />
        </colgroup>
        <thead>
          <tr className="grid-who" ref={head}>
            <td />
            <th scope="col" className="grid-subj">
              <b>{g.subject}</b>
              <br />
              {grid.subject.address ?? g.noAddress}
              <br />
              <span className="grid-muted">{g.id({ key: grid.subject.key })}</span>
            </th>
            {comps.map((c, i) => (
              <th scope="col" key={c.key} className={c.by === "owner" ? "grid-owner" : undefined}>
                <div className="grid-comp-head">
                  <span>
                    <b>{c.by === "owner" ? e.owner : g.comp({ n: i + 1 })}</b>
                    {c.by === "hand" && (
                      <>
                        {" "}
                        <TipOn text={e.handTip}>
                          <span className="grid-tag">{e.hand}</span>
                        </TipOn>
                      </>
                    )}
                    <br />
                    {c.address ?? g.noAddress}
                    <br />
                    <span className="grid-muted">{g.id({ key: c.key })}</span>
                  </span>
                  {onAct && (
                    <MoreMenu
                      small
                      label={e.more({ comp: g.comp({ n: i + 1 }) })}
                      items={menu(i)}
                      onAction={(a) => onAct(i, a as Action)}
                    />
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="grid-photos">
            <td />
            <td className="grid-subj">{photo(grid.subject.key, grid.subject.photo, subjName)}</td>
            {comps.map((c) => (
              <td key={c.key} className={c.by === "owner" ? "grid-owner" : undefined}>
                {photo(c.key, c.photo, c.address ?? g.id({ key: c.key }))}
              </td>
            ))}
          </tr>
        </tbody>
        <tbody className="grid-top">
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
          <GroupRows key={say.grid.groups(group)} group={group} owners={owners} shown={shown} />
        ))}
        <Gap n={comps.length} />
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
      {big && (
        <ModalWindow title={big.name} onClose={() => setBig(null)} className="photo-modal">
          <div className="photo-big">
            <img src={src(big.key)} alt="" />
          </div>
          <div className="form-actions">
            <span className="wiz-grow" />
            <Button className="button button-primary" onPress={() => setBig(null)}>
              {t.buttons.close}
            </Button>
          </div>
        </ModalWindow>
      )}
    </div>
  );
}

/** A field's rate and where it came from, on hover over its name. */
function rateTip(row: GridRow): string {
  const source = t.defend.source[row.source];
  return row.rate === null || row.rate === undefined
    ? t.defend.rateKinds({ source })
    : t.defend.rate({ rate: money(row.rate, CURRENCY), source });
}

/** A field: its values on one line, and the comps' adjustments for it on the line under (both on the same stripe),
 * which its button hides and shows. A field no comp is adjusted for has no adjustment line, and no button. */
function FieldRow({
  row,
  owners,
  band,
  shown,
}: {
  row: GridRow;
  owners: boolean[];
  band: boolean;
  shown: Shown;
}) {
  const name = say.fields.names(row.field);
  const adjusted = row.adjustments.some((a) => Math.round(a ?? 0) !== 0);
  const open = adjusted && !shown.hidden.has(row.field);
  const cls = (extra: string) => [extra, band ? "grid-band" : ""].filter(Boolean).join(" ");
  return (
    <>
      <tr className={cls(open ? "grid-field" : "grid-field grid-alone")}>
        <th scope="row">
          <span className="grid-name">
            {adjusted ? (
              <Fold
                open={open}
                label={open ? g.hideAdj({ name }) : g.showAdj({ name })}
                onToggle={() => shown.toggleAdj(row.field)}
              />
            ) : (
              <span className="grid-fold-space" />
            )}
            <TipOn text={rateTip(row)}>
              <span className={row.source === "model" ? undefined : "grid-ruled"}>{name}</span>
            </TipOn>
          </span>
        </th>
        <td className="grid-subj">{fieldValue(row.subject)}</td>
        {row.values.map((v, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a comp's column, in the grid's order
          <td key={i} className={owners[i] ? "grid-owner" : undefined}>
            {fieldValue(v)}
          </td>
        ))}
      </tr>
      {open && (
        <tr className={cls("grid-adj")}>
          <th scope="row">{g.adjustment}</th>
          <td className="grid-subj" />
          {row.values.map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a comp's column, in the grid's order
            <td key={i} className={owners[i] ? "grid-owner" : undefined}>
              {adjustment(row.adjustments[i] ?? 0)}
            </td>
          ))}
        </tr>
      )}
    </>
  );
}

/** A group: its name, then its fields one by one; or one line of their summed adjustments. A group set to "one row,
 * summed" (G4) is always that one line; any other folds to it and opens again. */
function GroupRows({ group, owners, shown }: { group: GridGroup; owners: boolean[]; shown: Shown }) {
  const name = say.grid.groups(group);
  const open = group.each && !shown.folded.has(name);
  return (
    <>
      <Gap n={group.totals.length} />
      <tbody className="grid-group">
        <tr className="grid-sec">
          <th scope="rowgroup">
            <span className="grid-name">
              {group.each ? (
                <Fold
                  open={open}
                  label={open ? g.foldGroup({ name }) : g.openGroup({ name })}
                  onToggle={() => shown.toggleGroup(name)}
                />
              ) : (
                <span className="grid-fold-space" />
              )}
              {name}
            </span>
          </th>
          <td className="grid-subj" />
          <td colSpan={group.totals.length} />
        </tr>
        {open ? (
          group.rows.map((r, i) => (
            <FieldRow key={r.field} row={r} owners={owners} band={i % 2 === 1} shown={shown} />
          ))
        ) : (
          <tr className="grid-together">
            <th scope="row">
              <span className="grid-name">
                <span className="grid-fold-space" />
                {g.together({ n: group.rows.length })}
              </span>
            </th>
            <td className="grid-subj" />
            {group.totals.map((v, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a comp's column, in the grid's order
              <td key={i} className={owners[i] ? "grid-owner" : undefined}>
                {adjustment(v)}
              </td>
            ))}
          </tr>
        )}
      </tbody>
    </>
  );
}

/** Room between the groups (and after the last), so each group's outline stands on its own; the subject's column
 * runs on through it. */
function Gap({ n }: { n: number }) {
  return (
    <tbody className="grid-gap" aria-hidden="true">
      <tr>
        <td />
        <td className="grid-subj" />
        <td colSpan={n} />
      </tr>
    </tbody>
  );
}
