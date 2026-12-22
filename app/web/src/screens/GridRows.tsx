/** How a model group's grids group their rows (SPEC §6, G4): a Data wizard step. Every field the model uses is in one
 * group; a group shows its fields one row each, or as one row with their adjustments summed. The suggestion comes from
 * the fields' names; the user has the final say. Each change is saved at once. A suggested group the user hasn't
 * renamed is named by the catalog (`say.grid.groups`). */
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button, Input, TextField } from "react-aria-components";
import { type FieldGroup, useGridSetup, useResetGridSetup, useSaveGridSetup } from "../api/grids";
import { type FieldRule, useFieldRules, useSaveFieldRules } from "../api/rules";
import pencilIcon from "../assets/noto/emoji_u270f.svg";
import { AddButton } from "../components/AddButton";
import { SmallButton } from "../components/Buttons";
import { Choice } from "../components/Form";
import { RemoveButton } from "../components/RemoveButton";
import { Seg } from "../components/Seg";
import { Tip } from "../components/Tip";
import { Loading } from "../components/Waiting";
import { say, t } from "../wording";
import { Hint, Num } from "./CompRules";

const r = t.data.rows;

export function GridRows({ projectId, group }: { projectId: string; group: string }) {
  const setup = useGridSetup(projectId, group);
  const ways = useFieldRules(projectId, group);
  if (!setup.data)
    return <Loading q={setup} qkey={["grid", projectId, group, "setup"]} doing={t.project.loading} />;
  if (!ways.data)
    return <Loading q={ways} qkey={["rules", projectId, group, "fields"]} doing={t.project.loading} />;
  return <Keyed projectId={projectId} group={group} setup={setup.data} ways={ways.data} />;
}

/** Which groups are open (by name) outlives the page's restarts below, so a change doesn't fold them all away. */
function Keyed({
  projectId,
  group,
  setup,
  ways,
}: {
  projectId: string;
  group: string;
  setup: { saved: boolean; groups: FieldGroup[] };
  ways: { fields: Record<string, FieldRule>; numeric: string[] };
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // Keyed on what's saved, so a reset (or a change made elsewhere) starts the page afresh.
  return (
    <Groups
      key={JSON.stringify(setup.groups)}
      projectId={projectId}
      group={group}
      saved={setup.saved}
      start={setup.groups}
      rules={ways.fields}
      numeric={ways.numeric}
      open={open}
      setOpen={setOpen}
    />
  );
}

function Groups({
  projectId,
  group,
  saved,
  start,
  rules: startRules,
  numeric,
  open,
  setOpen,
}: {
  projectId: string;
  group: string;
  saved: boolean;
  start: FieldGroup[];
  rules: Record<string, FieldRule>;
  numeric: string[];
  open: ReadonlySet<string>;
  setOpen: (open: ReadonlySet<string>) => void;
}) {
  // Shown at once; saved behind it (AGENTS.md).
  const [groups, setGroups] = useState(start);
  const [rules, setRules] = useState(startRules);
  const saveRules = useSaveFieldRules(projectId, group);
  const setRule = (field: string, rule: FieldRule) => {
    const next = { ...rules, [field]: rule };
    setRules(next);
    saveRules.mutate(next);
  };
  const counted = new Set(numeric);
  const save = useSaveGridSetup(projectId, group);
  const reset = useResetGridSetup(projectId, group);
  const change = (next: FieldGroup[]) => {
    setGroups(next);
    save.mutate(next);
  };
  const options = groups.map((g, i) => [String(i), say.grid.groups(g)] as const);
  const move = (field: string, to: number) =>
    change(
      groups.map((g, i) => ({
        ...g,
        fields: i === to ? [...g.fields, field] : g.fields.filter((f) => f !== field),
      })),
    );
  const names = new Set(groups.map((g) => say.grid.groups(g)));
  let n = groups.length + 1;
  while (names.has(r.newGroup({ n }))) n += 1;
  return (
    <div className="rows-setup">
      <p className="data-from">
        {saved ? r.yours : r.suggested}{" "}
        {saved && <SmallButton onPress={() => reset.mutate(undefined)}>{r.reset}</SmallButton>}
      </p>
      {save.error && <p className="data-why">{save.error.message}</p>}
      {saveRules.error && <p className="data-why">{saveRules.error.message}</p>}
      {groups.map((g, i) => {
        const label = say.grid.groups(g);
        const isOpen = open.has(label);
        const fold = () => {
          const next = new Set(open);
          if (isOpen) next.delete(label);
          else next.add(label);
          setOpen(next);
        };
        return (
          <section className={isOpen ? "rows-group" : "rows-group shut"} key={label} aria-label={label}>
            <div className="rows-bar">
              <Button
                className="tool-button rows-fold"
                aria-expanded={isOpen}
                aria-label={isOpen ? r.fold({ name: label }) : r.unfold({ name: label })}
                onPress={fold}
              >
                <ChevronRight aria-hidden="true" size="1em" className="disclose-icon" />
              </Button>
              <GroupName
                group={g}
                onSave={(name) => {
                  const typed = name ?? (g.key ? t.grid.groups[g.key] : label);
                  if (isOpen && typed) setOpen(new Set([...open].map((x) => (x === label ? typed : x))));
                  change(groups.map((x, j) => (j === i ? { ...x, name } : x)));
                }}
              />
              <span className="wiz-grow" />
              <Seg
                label={label}
                value={g.each ? "each" : "total"}
                options={[
                  ["each", r.each],
                  ["total", r.total],
                ]}
                onChange={(v) => change(groups.map((x, j) => (j === i ? { ...x, each: v === "each" } : x)))}
              />
              {g.fields.length === 0 && groups.length > 1 && (
                <RemoveButton what={label} onPress={() => change(groups.filter((_, j) => j !== i))} />
              )}
            </div>
            {isOpen &&
              (g.fields.length === 0 ? (
                <p className="rows-empty">{r.empty}</p>
              ) : (
                <div className="rows-table">
                  <div className="rules-cell rules-th">{t.rules.field}</div>
                  <div className="rules-cell rules-th">{t.rules.inGroup}</div>
                  <div className="rules-cell rules-th">
                    <Hint text={t.rules.directionTip}>{t.rules.direction}</Hint>
                  </div>
                  <div className="rules-cell rules-th">
                    <Hint text={t.rules.rateTip}>{t.rules.rate}</Hint>
                  </div>
                  {g.fields.map((f) => {
                    const name = say.fields.names(f);
                    const rule: FieldRule = rules[f] ?? { direction: null, rate: null };
                    return (
                      <div className="rules-row" key={f}>
                        <div className="rules-cell">{name}</div>
                        <div className="rules-cell">
                          <Choice
                            label={r.moveTo({ field: name })}
                            hideLabel
                            value={String(i)}
                            options={options}
                            onChange={(v) => move(f, Number(v))}
                          />
                        </div>
                        {counted.has(f) ? (
                          <>
                            <div className="rules-cell">
                              <Choice
                                label={`${name} · ${t.rules.direction}`}
                                hideLabel
                                value={rule.direction ?? "either"}
                                options={[
                                  ["either", t.rules.either],
                                  ["up", t.rules.up],
                                  ["down", t.rules.down],
                                ]}
                                onChange={(v) =>
                                  setRule(f, {
                                    rate: rule.rate ?? null,
                                    direction: v === "either" ? null : v,
                                  })
                                }
                              />
                            </div>
                            <div className="rules-cell">
                              <Num
                                label={`${name} · ${t.rules.rate}`}
                                value={rule.rate ?? null}
                                blank
                                onSave={(rate) => setRule(f, { direction: rule.direction ?? null, rate })}
                              />
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="rules-cell rows-none">—</div>
                            <div className="rules-cell rows-none">—</div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
          </section>
        );
      })}
      <AddButton
        onPress={() => change([...groups, { name: r.newGroup({ n }), key: null, each: true, fields: [] }])}
      >
        {r.addGroup}
      </AddButton>
    </div>
  );
}

/** A group's name: its words, and a pencil that turns them into a box to type in, saved when the box is left (Enter
 * leaves it; Escape puts the name back). A suggested group given back its own name is the suggestion's again (none
 * of the user's). */
function GroupName({ group, onSave }: { group: FieldGroup; onSave: (name: string | null) => void }) {
  const name = say.grid.groups(group);
  const [text, setText] = useState<string | null>(null);
  if (text === null)
    return (
      <span className="rows-name">
        {name}
        <Tip text={r.rename({ name })}>
          <Button
            className="tool-button rows-pencil"
            aria-label={r.rename({ name })}
            onPress={() => setText(name)}
          >
            <img src={pencilIcon} alt="" />
          </Button>
        </Tip>
      </span>
    );
  return (
    <TextField
      className="rows-name-edit"
      aria-label={r.name}
      value={text}
      onChange={setText}
      autoFocus
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setText(null);
      }}
      onBlur={() => {
        const typed = text.trim();
        if (typed && typed !== name) onSave(group.key && typed === t.grid.groups[group.key] ? null : typed);
        setText(null);
      }}
    >
      <Input className="input" />
    </TextField>
  );
}
