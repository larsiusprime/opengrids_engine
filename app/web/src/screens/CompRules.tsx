/** A model group's comp rules (SPEC D21, rules.py): which sales are comps, how far the search may widen, how many
 * comps a grid shows and how they're ranked. Labels are short; what each does is on hover (D20). Each change is shown
 * at once and saved behind it; every grid in the group follows. */
import { useState } from "react";
import { Button, Focusable, Input, TextField } from "react-aria-components";
import { type Band, type CompRules as Rules, useResetRules, useRules, useSaveRules } from "../api/rules";
import { AddButton } from "../components/AddButton";
import { SmallButton } from "../components/Buttons";
import { Disclose } from "../components/Disclose";
import { Choice, Tick } from "../components/Form";
import { RemoveButton } from "../components/RemoveButton";
import { Seg } from "../components/Seg";
import { Tip } from "../components/Tip";
import { Loading } from "../components/Waiting";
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

/** A label with its explanation on hover (D20). */
export function Hint({ text, children }: { text: string; children: string }) {
  return (
    <Tip text={text}>
      <Focusable>
        <span className="rules-hint">{children}</span>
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
  const [advanced, setAdvanced] = useState(false);
  const save = useSaveRules(projectId, group);
  const reset = useResetRules(projectId, group);
  const change = (next: Rules) => {
    setRules(next);
    save.mutate(next);
  };
  const level = (l: string) => say.fields.names(l);
  const area = rules.area;
  const from = area.start ? levels.indexOf(area.start) : -1;
  const setBand = (i: number, b: Band) =>
    change({ ...rules, bands: rules.bands.map((x, j) => (j === i ? b : x)) });
  const unitOf = (b: Band) => (b.unit === "pct" ? r.pct : undefined);
  const used = new Set(rules.bands.map((b) => b.field));
  const a = rules.advanced;
  return (
    <div className="rules">
      {save.error && <p className="error">{save.error.message}</p>}
      <div className="rules-grid">
        <span />
        <span className="rules-head">{r.start}</span>
        <span className="rules-head">{r.widen}</span>
        <span />

        <Hint text={r.areaTip}>{r.area}</Hint>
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
        {area.start ? (
          <Choice
            label={r.widen}
            hideLabel
            value={area.widen ?? area.start}
            options={[...levels.slice(from).map((l) => [l, level(l)] as const), ["any", r.any] as const]}
            onChange={(w) => change({ ...rules, area: { ...area, widen: w } })}
          />
        ) : (
          <span />
        )}
        <span />

        <Hint text={r.bandTip}>{r.distance}</Hint>
        {rules.distance ? (
          <>
            <Num
              label={r.distance}
              value={rules.distance.start}
              unit={r.mi}
              onSave={(n) =>
                rules.distance && change({ ...rules, distance: { ...rules.distance, start: n ?? 0 } })
              }
            />
            <Num
              label={`${r.distance} · ${r.widen}`}
              value={rules.distance.widen}
              unit={r.mi}
              onSave={(n) =>
                rules.distance && change({ ...rules, distance: { ...rules.distance, widen: n ?? 0 } })
              }
            />
          </>
        ) : (
          <>
            <span />
            <span />
          </>
        )}
        <span />

        {rules.bands.map((b, i) => (
          <BandRow
            key={b.field}
            band={b}
            unit={unitOf(b)}
            onChange={(x) => setBand(i, x)}
            onRemove={() => change({ ...rules, bands: rules.bands.filter((_, j) => j !== i) })}
          />
        ))}
      </div>
      {adding ? (
        <NewRule
          fields={fields.filter((f) => !used.has(f))}
          numeric={numeric}
          onAdd={(b) => {
            setAdding(false);
            change({ ...rules, bands: [...rules.bands, b] });
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <AddButton onPress={() => setAdding(true)}>{r.addRule}</AddButton>
      )}

      <div className="rules-grid rules-grid-2">
        <Hint text={r.widenBelowTip}>{r.widenBelow}</Hint>
        <Num
          label={r.widenBelow}
          value={rules.widen_below}
          unit={r.sales}
          onSave={(n) => change({ ...rules, widen_below: Math.round(n ?? 0) })}
        />
        <span>{r.comps}</span>
        <Num
          label={r.comps}
          value={rules.comps}
          onSave={(n) => change({ ...rules, comps: Math.max(1, Math.round(n ?? 1)) })}
        />
        <Hint text={r.rankTip}>{r.rank}</Hint>
        <Choice
          label={r.rank}
          hideLabel
          value={rules.rank}
          options={[
            ["smallest_adj", r.rankSmallest],
            ["closest_price", r.rankPrice],
          ]}
          onChange={(rank) => change({ ...rules, rank })}
        />
        <Hint text={r.capTip}>{r.cap}</Hint>
        <Num
          label={r.cap}
          value={rules.cap}
          unit={r.pct}
          blank
          onSave={(n) => change({ ...rules, cap: n })}
        />
      </div>

      <Disclose open={advanced} onPress={() => setAdvanced(!advanced)}>
        {r.advanced}
      </Disclose>
      {advanced && (
        <div className="rules-advanced">
          <div className="rules-grid rules-grid-2">
            <Hint text={r.reserveTip}>{r.reserve}</Hint>
            <Num
              label={r.reserve}
              value={a.reserve}
              unit={r.sales}
              onSave={(n) => change({ ...rules, advanced: { ...a, reserve: Math.round(n ?? 25) } })}
            />
            <Hint text={r.perFieldTip}>{r.perField}</Hint>
            <Num
              label={r.perField}
              value={a.per_field}
              onSave={(n) => change({ ...rules, advanced: { ...a, per_field: Math.round(n ?? 0) } })}
            />
          </div>
          <Tick
            isSelected={a.bracketed}
            onChange={(bracketed) => change({ ...rules, advanced: { ...a, bracketed } })}
          >
            {r.bracketed}
          </Tick>
          <Tip text={r.shrinkTip}>
            <Focusable>
              <span className="tip-target">
                <Tick
                  isSelected={a.shrink}
                  onChange={(shrink) => change({ ...rules, advanced: { ...a, shrink } })}
                >
                  {r.shrink}
                </Tick>
              </span>
            </Focusable>
          </Tip>
          <p>
            <SmallButton onPress={() => reset.mutate(undefined)}>{r.defaults}</SmallButton>
          </p>
        </div>
      )}
    </div>
  );
}

function BandRow({
  band,
  unit,
  onChange,
  onRemove,
}: {
  band: Band;
  unit: string | undefined;
  onChange: (b: Band) => void;
  onRemove: () => void;
}) {
  const name = say.fields.names(band.field);
  return (
    <>
      <Hint text={band.unit === "same" ? r.sameTip : r.bandTip}>{name}</Hint>
      {band.unit === "same" ? (
        <span className="rules-same">{r.same}</span>
      ) : (
        <Num
          label={name}
          value={band.start}
          {...(unit ? { unit } : {})}
          onSave={(n) => onChange({ ...band, start: n ?? 0 })}
        />
      )}
      {band.unit === "same" ? (
        <span />
      ) : (
        <Num
          label={`${name} · ${r.widen}`}
          value={band.widen}
          {...(unit ? { unit } : {})}
          onSave={(n) => onChange({ ...band, widen: n ?? 0 })}
        />
      )}
      <RemoveButton what={r.ruleOn({ field: name })} onPress={onRemove} />
    </>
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
