/** Preparing a grid by hand (SPEC D21): the defender chooses which comps it shows, never the rules. Swap a comp for
 * one on the reserve list, add the owner's comp, move or remove one; Reset gives the rules' comps back. The grid says
 * it was edited, and each comp says who chose it. Kept per parcel (prep.py), so it reopens the same way. */
import { useState } from "react";
import { Button, Input, Label, SearchField } from "react-aria-components";
import {
  type Comp,
  type Grid,
  type Outside,
  type Pick,
  type Search,
  useFindSale,
  useResetComps,
  useSetAdded,
  useSetComps,
} from "../api/grids";
import { ModalWindow } from "../components/ModalWindow";
import { TipOn } from "../components/Tip";
import { money, num } from "../lib/format";
import { offerUndo } from "../lib/undo";
import { say, t } from "../wording";

const g = t.grid;
const e = t.defend;
const CURRENCY = "USD";

export type Action = "swap" | "left" | "right" | "remove";

const picks = (comps: Comp[]): Pick[] => comps.map((c) => ({ key: c.key, owner: c.by === "owner" }));

/** What the grid's controls do: each change is saved, and the grid comes back with it. */
export function useEdit(projectId: string, group: string, grid: Grid) {
  const key = grid.subject.key;
  const set = useSetComps(projectId, group, key);
  const reset = useResetComps(projectId, group, key);
  const setAdded = useSetAdded(projectId, group, key);
  const [adding, setAdding] = useState(false);
  const putAdded = (next: string[]) => setAdded.mutate(next);
  const now = picks(grid.comps);
  const [swapping, setSwapping] = useState<number | null>(null);
  const [owner, setOwner] = useState(false);
  const put = (next: Pick[]) => set.mutate(next);
  const act = (i: number, a: Action) => {
    if (a === "swap") return setSwapping(i);
    const next = [...now];
    const j = a === "left" ? i - 1 : i + 1;
    if (a === "remove") {
      next.splice(i, 1);
      put(next);
      offerUndo(e.removed({ comp: g.comp({ n: i + 1 }) }), () => put(now));
      return;
    }
    const a1 = next[i];
    const a2 = next[j];
    if (!a1 || !a2) return;
    next[i] = a2;
    next[j] = a1;
    put(next);
  };
  return {
    act,
    error: set.error ?? reset.error ?? setAdded.error,
    openAdd: () => setAdding(true),
    reset: () => {
      reset.mutate(undefined);
      offerUndo(e.resetDone, () => put(now));
    },
    openOwner: () => setOwner(true),
    dialogs: (
      <>
        {swapping !== null && (
          <SwapDialog
            grid={grid}
            at={swapping}
            onUse={(k) => {
              put(now.map((p, i) => (i === swapping ? { key: k, owner: false } : p)));
              setSwapping(null);
            }}
            onClose={() => setSwapping(null)}
          />
        )}
        {adding && (
          <AddFieldDialog
            grid={grid}
            busy={setAdded.isPending}
            onAdd={(f) => {
              putAdded([...grid.added, f]);
              offerUndo(e.fieldAdded({ name: say.fields.names(f) }), () => putAdded(grid.added));
            }}
            onTakeOut={(f) => {
              putAdded(grid.added.filter((x) => x !== f));
              offerUndo(e.fieldTakenOut({ name: say.fields.names(f) }), () => putAdded(grid.added));
            }}
            onClose={() => setAdding(false)}
          />
        )}
        {owner && (
          <OwnerDialog
            projectId={projectId}
            group={group}
            grid={grid}
            onAdd={(k) => {
              const there = now.some((p) => p.key === k);
              put(
                there
                  ? now.map((p) => (p.key === k ? { ...p, owner: true } : p))
                  : [...now, { key: k, owner: true }],
              );
              setOwner(false);
            }}
            onClose={() => setOwner(false)}
          />
        )}
      </>
    ),
  };
}

/** "Edited: 2 of 5 by hand", who chose which on hover, and Reset. */
export function Edited({ grid, onReset }: { grid: Grid; onReset: () => void }) {
  const hand = grid.comps.filter((c) => c.by === "hand").length;
  const owner = grid.comps.filter((c) => c.by === "owner").length;
  const rules = grid.comps.length - hand - owner;
  const tip = hand + owner === 0 ? e.reorderedOnly : e.editedTip({ hand, owner, rules });
  return (
    <div className="grid-edited">
      <TipOn text={tip}>
        <span className="rules-hint">{e.edited({ n: hand + owner, all: grid.comps.length })}</span>
      </TipOn>
      <Button className="button button-small" onPress={onReset}>
        {e.reset}
      </Button>
    </div>
  );
}

/** "Found in neighborhood 1001: 14 sales passed the rules. Not widened." */
export function searchTip(search: Search): string {
  const steps = search.widened.map((w) => {
    if (w.action === "ladder") return e.stepLadder({ level: say.fields.names(String(w.to ?? "")) });
    const field = w.field ? say.fields.names(w.field) : w.kind === "spatial" ? t.rules.area : g.distance;
    if (w.action === "drop") return e.stepDrop({ field });
    const unit = w.unit === "mi" ? ` ${g.miles({ miles: "" }).trim()}` : w.unit === "%" ? "%" : "";
    return e.stepRelax({
      field,
      to:
        typeof w.to === "number"
          ? w.to.toLocaleString(undefined, { maximumFractionDigits: 2 })
          : String(w.to ?? ""),
      unit,
    });
  });
  const found = e.found({ sales: search.sales, needed: search.needed > search.sales ? search.needed : 0 });
  return steps.length ? `${found} ${e.foundWidened({ steps: steps.join("; ") })}` : found;
}

function SwapDialog({
  grid,
  at,
  onUse,
  onClose,
}: {
  grid: Grid;
  at: number;
  onUse: (key: string) => void;
  onClose: () => void;
}) {
  const shown = new Set(grid.comps.map((c) => c.key));
  return (
    <ModalWindow
      title={e.swapTitle({ comp: g.comp({ n: at + 1 }) })}
      onClose={onClose}
      className="swap-modal"
    >
      <table className="tbl house swap-bench">
        <thead>
          <tr>
            <th>{g.parcel}</th>
            <th>{g.address}</th>
            <th>{g.sold}</th>
            <th className="num">{g.timePrice}</th>
            <th className="num">
              <TipOn text={e.netAdjTip}>
                <span className="rules-hint">{e.netAdj}</span>
              </TipOn>
            </th>
            <th className="num">{g.distance}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {grid.bench.map((b) => {
            const base = b.sale_price_time_adj;
            const pct = base ? (b.total_adjustment / base) * 100 : null;
            return (
              <tr key={b.key}>
                <td>{b.key}</td>
                <td>{b.address ?? g.noAddress}</td>
                <td>{b.sale_date ?? g.missing}</td>
                <td className="num">{money(base, CURRENCY)}</td>
                <td className="num">
                  {pct === null ? g.missing : `${pct > 0 ? "+" : ""}${num(pct, 1)}%`}
                  {!b.passes && (
                    <>
                      {" "}
                      <TipOn text={e.failsTip}>
                        <span className="pill pill-warn">{e.fails}</span>
                      </TipOn>
                    </>
                  )}
                </td>
                <td className="num">
                  {b.distance_miles === null ? g.missing : g.miles({ miles: num(b.distance_miles, 2) })}
                </td>
                <td>
                  {shown.has(b.key) ? (
                    <span className="grid-muted">{e.inGrid}</span>
                  ) : (
                    <Button className="button button-small" onPress={() => onUse(b.key)}>
                      {e.use}
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="form-actions">
        <span className="wiz-grow" />
        <Button className="button button-primary" onPress={onClose}>
          {e.close}
        </Button>
      </div>
    </ModalWindow>
  );
}

function outsideWords(o: Outside): string {
  const field = say.fields.names(o.field ?? "");
  if (o.kind === "area") return e.outsideArea({ level: field.toLowerCase() });
  if (o.kind === "distance") return e.outsideMiles({ miles: num(o.by ?? 0, 1) });
  if (o.kind === "same") return e.outsideSame({ field: field.toLowerCase() });
  const by = o.by ?? 0;
  const signed = `${by > 0 ? "+" : ""}${num(by, o.kind === "pct" ? 0 : 2)}`;
  return o.kind === "pct" ? e.outsidePct({ field, by: signed }) : e.outsideUnits({ field, by: signed });
}

/** "Show me bedrooms": the fields in the data the model doesn't use, any of which this grid can adjust for. The ones
 * added are listed first, each with Take out. */
function AddFieldDialog({
  grid,
  busy,
  onAdd,
  onTakeOut,
  onClose,
}: {
  grid: Grid;
  busy: boolean;
  onAdd: (field: string) => void;
  onTakeOut: (field: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const all = [...grid.added, ...grid.addable];
  const list = all.filter(
    (f) => !words || say.fields.names(f).toLowerCase().includes(words) || f.toLowerCase().includes(words),
  );
  const isIn = new Set(grid.added);
  return (
    <ModalWindow title={e.addFieldTitle} onClose={onClose} className="owner-modal">
      <p className="data-note">{e.addFieldWhy}</p>
      {all.length === 0 ? (
        <p className="data-note">{e.noFields}</p>
      ) : (
        <>
          <SearchField className="field field-long" value={q} onChange={setQ} autoFocus>
            <Label className="field-label">{e.findField}</Label>
            <Input className="input" />
          </SearchField>
          {list.length === 0 && <p className="data-note">{e.noField({ q: q.trim() })}</p>}
          <ul className="owner-sales add-fields">
            {list.map((f) => (
              <li key={f}>
                <b>{say.fields.names(f)}</b>
                {isIn.has(f) ? (
                  <span className="add-fields-in">
                    <span className="grid-muted">{e.inGrid}</span>
                    <Button className="button button-small" isDisabled={busy} onPress={() => onTakeOut(f)}>
                      {e.takeOut}
                    </Button>
                  </span>
                ) : (
                  <Button className="button button-small" isDisabled={busy} onPress={() => onAdd(f)}>
                    {e.add}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="form-actions">
        <span className="wiz-grow" />
        <Button className="button" onPress={onClose}>
          {e.close}
        </Button>
      </div>
    </ModalWindow>
  );
}

function OwnerDialog({
  projectId,
  group,
  grid,
  onAdd,
  onClose,
}: {
  projectId: string;
  group: string;
  grid: Grid;
  onAdd: (key: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const found = useFindSale(projectId, group, grid.subject.key, q);
  const list = q.trim() ? found.data : undefined;
  const owners = new Set(grid.comps.filter((c) => c.by === "owner").map((c) => c.key));
  return (
    <ModalWindow title={e.owner} onClose={onClose} className="owner-modal">
      <SearchField className="field field-long" value={q} onChange={setQ} autoFocus>
        <Label className="field-label">{e.findSale}</Label>
        <Input className="input" />
      </SearchField>
      {found.error && <p className="error">{found.error.message}</p>}
      {list && list.length === 0 && <p className="data-note">{e.noSale({ q: q.trim() })}</p>}
      {list && list.length > 0 && (
        <ul className="owner-sales">
          {list.map((s) => (
            <li key={s.key}>
              <div>
                <b>{s.address ?? g.noAddress}</b> <span className="grid-muted">{g.id({ key: s.key })}</span>
                <br />
                {s.sale_date ?? g.missing} · {money(s.sale_price, CURRENCY)}
                {s.distance_miles !== null && <> · {g.miles({ miles: num(s.distance_miles, 2) })}</>}
                {s.outside.length > 0 && (
                  <div className="pills">
                    {s.outside.map((o) => (
                      <TipOn key={`${o.kind}${o.field}`} text={e.outsideTip}>
                        <span className="pill pill-warn">{outsideWords(o)}</span>
                      </TipOn>
                    ))}
                  </div>
                )}
              </div>
              {owners.has(s.key) ? (
                <span className="grid-muted">{e.added}</span>
              ) : (
                <Button className="button button-small" onPress={() => onAdd(s.key)}>
                  {e.add}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="form-actions">
        <span className="wiz-grow" />
        <Button className="button" onPress={onClose}>
          {e.close}
        </Button>
      </div>
    </ModalWindow>
  );
}
