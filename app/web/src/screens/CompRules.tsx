/** A model group's comp rules (SPEC D21, rules.py): which sales are comps, how far the search may widen, how many
 * comps a grid shows and how they're ranked. Labels are short; what each does is on hover (D20). Each change is shown
 * at once and saved behind it; every grid in the group follows. */
import { ArrowDown, ArrowUp, Check as CheckIcon, CircleHelp } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, Checkbox, Focusable, Input, TextField } from "react-aria-components";
import { type Band, type CompRules as Rules, useResetRules, useRules, useSaveRules } from "../api/rules";
import { AddButton } from "../components/AddButton";
import { FoldBar } from "../components/FoldBar";
import { Choice } from "../components/Form";
import { RemoveButton } from "../components/RemoveButton";
import { Seg } from "../components/Seg";
import { Tip } from "../components/Tip";
import { Loading } from "../components/Waiting";
import { useAtOnce } from "../lib/hooks";
import { offerUndo } from "../lib/undo";
import { say, t } from "../wording";

const r = t.rules;

export function CompRules({ projectId, group }: { projectId: string; group: string }) {
  const view = useRules(projectId, group);
  if (!view.data) return <Loading q={view} qkey={["rules", projectId, group]} doing={t.project.loading} />;
  const v = view.data;
  // Keyed on what's saved, so Back to the defaults starts the page afresh.
  return (
    <Form
      key={JSON.stringify(v.rules)}
      projectId={projectId}
      group={group}
      start={v.rules}
      levels={v.levels}
      fields={v.fields}
      numeric={v.numeric}
    />
  );
}

/** A label with its explanation on hover (D20): a (?) before it, so the marks line up down a column. As a table's
 * label cell (`cell`), the whole cell is what's hovered. */
export function Hint({ text, cell = false, children }: { text: string; cell?: boolean; children: string }) {
  return (
    <Tip text={text}>
      <Focusable>
        <span className={cell ? "hint rules-cell rules-label" : "hint"}>
          <CircleHelp aria-hidden="true" size="1em" className="hint-icon" />
          {children}
        </span>
      </Focusable>
    </Tip>
  );
}

/** A number typed in place: kept as typed, saved when the box is left. Blank is none where `blank` allows it. */
export function Num({
  label,
  value,
  onSave,
  unit,
  blank = false,
}: {
  label: string;
  value: number | null;
  onSave: (v: number | null) => void;
  unit?: string;
  blank?: boolean;
}) {
  const shown = value === null ? "" : String(value);
  const [text, setText] = useState(shown);
  return (
    <span className="rules-num">
      <TextField
        aria-label={label}
        value={text}
        onChange={setText}
        onBlur={() => {
          const typed = text.trim();
          if (typed === "" && blank) {
            if (value !== null) onSave(null);
            return;
          }
          const n = Number(typed);
          if (typed === "" || !Number.isFinite(n) || n < 0) setText(shown);
          else if (n !== value) onSave(n);
        }}
      >
        <Input className="input" inputMode="decimal" />
      </TextField>
      {unit && <span className="rules-unit">{unit}</span>}
    </span>
  );
}

/** A plain cell of the table. */
function Cell({ children, wide = false }: { children?: ReactNode; wide?: boolean }) {
  return <div className={wide ? "rules-cell rules-wide" : "rules-cell"}>{children}</div>;
}

/** A cell at the table's edge, beside a row: a rule's ↑ ↓ on the left, its − on the right. */
function Gutter({ side, children }: { side: "left" | "right"; children?: ReactNode }) {
  return <div className={`rules-gut rules-gut-${side}`}>{children}</div>;
}

function Move({
  label,
  up,
  disabled,
  onPress,
}: {
  label: string;
  up: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <Tip text={label}>
      <Button className="move-x" aria-label={label} isDisabled={disabled} onPress={onPress}>
        <Icon aria-hidden="true" size="1em" strokeWidth={3} />
      </Button>
    </Tip>
  );
}

/** A yes-or-no setting, its label in the row's label cell. */
function Check({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const [selected, press] = useAtOnce(value);
  return (
    <Checkbox
      className="tick"
      aria-label={label}
      isSelected={selected}
      onChange={(v) => {
        press(v);
        onChange(v);
      }}
    >
      {({ isSelected }) => (
        <span className="tick-box" aria-hidden="true">
          {isSelected && <CheckIcon size="0.85em" strokeWidth={3.5} />}
        </span>
      )}
    </Checkbox>
  );
}

function Form({
  projectId,
  group,
  start,
  levels,
  fields,
  numeric,
}: {
  projectId: string;
  group: string;
  start: Rules;
  levels: string[];
  fields: string[];
  numeric: string[];
}) {
  const [rules, setRules] = useState(start);
  const [adding, setAdding] = useState(false);
  const [matchOpen, setMatchOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const save = useSaveRules(projectId, group);
  const change = (next: Rules) => {
    setRules(next);
    save.mutate(next);
  };
  const level = (l: string) => say.fields.names(l);
  const area = rules.area;
  const from = area.start ? levels.indexOf(area.start) : -1;
  const setBand = (field: string, b: Band) =>
    change({ ...rules, bands: rules.bands.map((x) => (x.field === field ? b : x)) });
  const used = new Set(rules.bands.map((b) => b.field));
  const a = rules.advanced;
  const order = rules.order;
  const move = (i: number, by: number) => {
    const next = [...order];
    const j = i + by;
    [next[i], next[j]] = [next[j] as string, next[i] as string];
    change({ ...rules, order: next });
  };
  const nameOf = (id: string) =>
    id === "area" ? r.area : id === "distance" ? r.distance : say.fields.names(id);

  /** One rule's cells: its label, Start and Widen to. */
  const ruleCells = (id: string) => {
    if (id === "area")
      return (
        <>
          <Hint cell text={r.areaTip}>
            {r.area}
          </Hint>
          <Cell>
            <Choice
              label={r.area}
              hideLabel
              value={area.start ?? "off"}
              options={[...levels.map((l) => [l, level(l)] as const), ["off", r.off] as const]}
              onChange={(s) =>
                change({
                  ...rules,
                  area: s === "off" ? { start: null, widen: null } : { start: s, widen: area.widen ?? "any" },
                })
              }
            />
          </Cell>
          <Cell>
            {area.start && (
              <Choice
                label={r.widen}
                hideLabel
                value={area.widen ?? area.start}
                options={[...levels.slice(from).map((l) => [l, level(l)] as const), ["any", r.any] as const]}
                onChange={(w) => change({ ...rules, area: { ...area, widen: w } })}
              />
            )}
          </Cell>
        </>
      );
    if (id === "distance") {
      const d = rules.distance;
      return (
        <>
          <Hint cell text={r.bandTip}>
            {r.distance}
          </Hint>
          <Cell>
            {d && (
              <Num
                label={r.distance}
                value={d.start}
                unit={r.mi}
                onSave={(n) => change({ ...rules, distance: { ...d, start: n ?? 0 } })}
              />
            )}
          </Cell>
          <Cell>
            {d && (
              <Num
                label={`${r.distance} · ${r.widen}`}
                value={d.widen}
                unit={r.mi}
                onSave={(n) => change({ ...rules, distance: { ...d, widen: n ?? 0 } })}
              />
            )}
          </Cell>
        </>
      );
    }
    const b = rules.bands.find((x) => x.field === id);
    if (!b) return null;
    const name = say.fields.names(b.field);
    const unit = b.unit === "pct" ? { unit: r.pct } : {};
    return (
      <>
        <Hint cell text={b.unit === "same" ? r.sameTip : r.bandTip}>
          {name}
        </Hint>
        <Cell>
          {b.unit === "same" ? (
            <span className="rules-same">{r.same}</span>
          ) : (
            <Num
              label={name}
              value={b.start}
              {...unit}
              onSave={(n) => setBand(id, { ...b, start: n ?? 0 })}
            />
          )}
        </Cell>
        <Cell>
          {b.unit !== "same" && (
            <Num
              label={`${name} · ${r.widen}`}
              value={b.widen}
              {...unit}
              onSave={(n) => setBand(id, { ...b, widen: n ?? 0 })}
            />
          )}
        </Cell>
      </>
    );
  };

  return (
    <div className="rules">
      {save.error && <p className="error">{save.error.message}</p>}
      <div className="rules-table">
        <FoldBar
          open={matchOpen}
          onToggle={() => setMatchOpen(!matchOpen)}
          label={matchOpen ? r.fold({ name: r.match }) : r.unfold({ name: r.match })}
          title={<span className="fold-bar-title">{r.match}</span>}
        />
        {matchOpen && (
          <>
            <Gutter side="left" />
            <div className="rules-cell rules-th">{r.field}</div>
            <div className="rules-cell rules-th">{r.start}</div>
            <div className="rules-cell rules-th">{r.widen}</div>
            <Gutter side="right" />
            {order.map((id, i) => {
              const band = id !== "area" && id !== "distance";
              const name = nameOf(id);
              return (
                <div key={id} className="rules-row">
                  <Gutter side="left">
                    <Move
                      label={r.moveUp({ rule: name })}
                      up
                      disabled={i === 0}
                      onPress={() => move(i, -1)}
                    />
                    <Move
                      label={r.moveDown({ rule: name })}
                      up={false}
                      disabled={i === order.length - 1}
                      onPress={() => move(i, 1)}
                    />
                  </Gutter>
                  {ruleCells(id)}
                  <Gutter side="right">
                    {band && (
                      <RemoveButton
                        what={r.ruleOn({ field: name })}
                        onPress={() =>
                          change({
                            ...rules,
                            bands: rules.bands.filter((x) => x.field !== id),
                            order: order.filter((x) => x !== id),
                          })
                        }
                      />
                    )}
                  </Gutter>
                </div>
              );
            })}
            <Gutter side="left" />
            <div className="rules-float">
              {adding ? (
                <NewRule
                  fields={fields.filter((f) => !used.has(f))}
                  numeric={numeric}
                  onAdd={(b) => {
                    setAdding(false);
                    change({ ...rules, bands: [...rules.bands, b], order: [...order, b.field] });
                  }}
                  onCancel={() => setAdding(false)}
                />
              ) : (
                <AddButton onPress={() => setAdding(true)}>{r.addRule}</AddButton>
              )}
            </div>
            <Gutter side="right" />
          </>
        )}
      </div>

      <div className="rules-table rules-settings">
        <FoldBar
          open={settingsOpen}
          onToggle={() => setSettingsOpen(!settingsOpen)}
          label={settingsOpen ? r.fold({ name: r.settings }) : r.unfold({ name: r.settings })}
          title={<span className="fold-bar-title">{r.settings}</span>}
        />
        {settingsOpen &&
          (
            [
              [
                r.widenBelow,
                r.widenBelowTip,
                <Num
                  key="v"
                  label={r.widenBelow}
                  value={rules.widen_below}
                  unit={r.sales}
                  onSave={(n) => change({ ...rules, widen_below: Math.round(n ?? 0) })}
                />,
              ],
              [
                r.perField,
                r.perFieldTip,
                <Num
                  key="v"
                  label={r.perField}
                  value={a.per_field}
                  onSave={(n) => change({ ...rules, advanced: { ...a, per_field: Math.round(n ?? 0) } })}
                />,
              ],
              [
                r.comps,
                r.compsTip,
                <Num
                  key="v"
                  label={r.comps}
                  value={rules.comps}
                  onSave={(n) => change({ ...rules, comps: Math.max(1, Math.round(n ?? 1)) })}
                />,
              ],
              [
                r.rank,
                r.rankTip,
                <Choice
                  key="v"
                  label={r.rank}
                  hideLabel
                  value={rules.rank}
                  options={[
                    ["smallest_adj", r.rankSmallest],
                    ["closest_price", r.rankPrice],
                  ]}
                  onChange={(rank) => change({ ...rules, rank })}
                />,
              ],
              [
                r.cap,
                r.capTip,
                <Num
                  key="v"
                  label={r.cap}
                  value={rules.cap}
                  unit={r.pct}
                  blank
                  onSave={(n) => change({ ...rules, cap: n })}
                />,
              ],
              [
                r.reserve,
                r.reserveTip,
                <Num
                  key="v"
                  label={r.reserve}
                  value={a.reserve}
                  unit={r.sales}
                  onSave={(n) => change({ ...rules, advanced: { ...a, reserve: Math.round(n ?? 25) } })}
                />,
              ],
              [
                r.bracketed,
                r.bracketedTip,
                <Check
                  key="v"
                  label={r.bracketed}
                  value={a.bracketed}
                  onChange={(bracketed) => change({ ...rules, advanced: { ...a, bracketed } })}
                />,
              ],
              [
                r.shrink,
                r.shrinkTip,
                <Check
                  key="v"
                  label={r.shrink}
                  value={a.shrink}
                  onChange={(shrink) => change({ ...rules, advanced: { ...a, shrink } })}
                />,
              ],
            ] as const
          ).map(([label, tip, control]) => (
            <div key={label} className="rules-row">
              <Gutter side="left" />
              <Hint cell text={tip}>
                {label}
              </Hint>
              <Cell wide>{control}</Cell>
              <Gutter side="right" />
            </div>
          ))}
      </div>
    </div>
  );
}

/** Back to the defaults, at the foot of the dialog: undone from the toast. Off while the rules are the defaults. */
export function ResetRules({ projectId, group }: { projectId: string; group: string }) {
  const view = useRules(projectId, group);
  const reset = useResetRules(projectId, group);
  const save = useSaveRules(projectId, group);
  const was = view.data?.saved ? view.data.rules : null;
  return (
    <Button
      className="button"
      isDisabled={!was || reset.isPending}
      onPress={() =>
        was && reset.mutate(undefined, { onSuccess: () => offerUndo(r.resetDone, () => save.mutate(was)) })
      }
    >
      {r.defaults}
    </Button>
  );
}

/** A new rule: a field, and whether a comp's value is within a percent of the subject's, within so much, or the
 * same. */
function NewRule({
  fields,
  numeric,
  onAdd,
  onCancel,
}: {
  fields: string[];
  numeric: string[];
  onAdd: (b: Band) => void;
  onCancel: () => void;
}) {
  const [field, setField] = useState<string | null>(null);
  const counted = field !== null && numeric.includes(field);
  const [unit, setUnit] = useState<Band["unit"]>("pct");
  const kind = counted ? unit : "same";
  return (
    <div className="rules-new">
      <Choice
        label={r.ruleField}
        value={field}
        options={fields.map((f) => [f, say.fields.names(f)] as const)}
        onChange={setField}
      />
      {counted && (
        <Seg
          label={r.ruleKind}
          value={unit}
          options={[
            ["pct", r.percent],
            ["units", r.units],
            ["same", r.same],
          ]}
          onChange={setUnit}
        />
      )}
      <Button
        className="button button-primary"
        isDisabled={field === null}
        onPress={() =>
          field &&
          onAdd({ field, unit: kind, start: kind === "pct" ? 10 : 0, widen: kind === "pct" ? 20 : 0 })
        }
      >
        {r.add}
      </Button>
      <Button className="button" onPress={onCancel}>
        {r.cancel}
      </Button>
    </div>
  );
}

/** The rules in a line, for Setup's list: "4 comps · Neighborhood · 1 mi · Living area ±20%". */
export function rulesSummary(rules: Rules): string {
  const parts: string[] = [];
  if (rules.area.start) parts.push(r.summaryArea({ level: say.fields.names(rules.area.start) }));
  if (rules.distance) parts.push(r.summaryMiles({ n: rules.distance.start }));
  for (const b of rules.bands) {
    const field = say.fields.names(b.field);
    if (b.unit === "same") parts.push(r.summarySame({ field }));
    else if (b.unit === "pct") parts.push(r.summaryPct({ field, n: b.start }));
    else parts.push(r.summaryUnits({ field, n: b.start }));
  }
  return t.setup.rulesValue({ comps: rules.comps, summary: parts.join(" · ") });
}
