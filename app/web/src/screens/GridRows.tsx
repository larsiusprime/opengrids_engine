/** How a model group's grids group their rows (SPEC §6, G4): a Data wizard step. Every field the model uses is in one
 * group; a group shows its fields one row each, or as one row with their adjustments summed. The suggestion comes from
 * the fields' names; the user has the final say. Each change is saved at once. A suggested group the user hasn't
 * renamed is named by the catalog (`say.grid.groups`). */
import { useState } from "react";
import { type FieldGroup, useGridSetup, useResetGridSetup, useSaveGridSetup } from "../api/grids";
import { type FieldRule, useFieldRules, useSaveFieldRules } from "../api/rules";
import { AddButton } from "../components/AddButton";
import { SmallButton } from "../components/Buttons";
import { Choice, Field } from "../components/Form";
import { RemoveButton } from "../components/RemoveButton";
import { Seg } from "../components/Seg";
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
  // Keyed on what's saved, so a reset (or a change made elsewhere) starts the page afresh.
  return (
    <Groups
      key={JSON.stringify(setup.data.groups)}
      projectId={projectId}
      group={group}
      saved={setup.data.saved}
      start={setup.data.groups}
      rules={ways.data.fields}
      numeric={ways.data.numeric}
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
}: {
  projectId: string;
  group: string;
  saved: boolean;
  start: FieldGroup[];
  rules: Record<string, FieldRule>;
  numeric: string[];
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
      {groups.map((g, i) => (
        <section className="rows-group" key={say.grid.groups(g)} aria-label={say.grid.groups(g)}>
          <div className="rows-head">
            <GroupName
              group={g}
              onSave={(name) => change(groups.map((x, j) => (j === i ? { ...x, name } : x)))}
            />
            <Seg
              label={say.grid.groups(g)}
              value={g.each ? "each" : "total"}
              options={[
                ["each", r.each],
                ["total", r.total],
              ]}
              onChange={(v) => change(groups.map((x, j) => (j === i ? { ...x, each: v === "each" } : x)))}
            />
            <span className="rows-count">{r.fields({ n: g.fields.length })}</span>
            {g.fields.length === 0 && groups.length > 1 && (
              <RemoveButton
                what={say.grid.groups(g)}
                onPress={() => change(groups.filter((_, j) => j !== i))}
              />
            )}
          </div>
          {g.fields.length === 0 ? (
            <p className="data-note">{r.empty}</p>
          ) : (
            <ul className="rows-fields rows-ruled">
              <li className="rows-fields-head">
                <span>{t.rules.field}</span>
                <span>{t.rules.inGroup}</span>
                <Hint text={t.rules.directionTip}>{t.rules.direction}</Hint>
                <Hint text={t.rules.rateTip}>{t.rules.rate}</Hint>
              </li>
              {g.fields.map((f) => {
                const name = say.fields.names(f);
                const rule: FieldRule = rules[f] ?? { direction: null, rate: null };
                return (
                  <li key={f}>
                    <span className="rows-label">{name}</span>
                    <Choice
                      label={r.moveTo({ field: name })}
                      hideLabel
                      value={String(i)}
                      options={options}
                      onChange={(v) => move(f, Number(v))}
                    />
                    {counted.has(f) ? (
                      <>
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
                            setRule(f, { rate: rule.rate ?? null, direction: v === "either" ? null : v })
                          }
                        />
                        <Num
                          label={`${name} · ${t.rules.rate}`}
                          value={rule.rate ?? null}
                          blank
                          onSave={(rate) => setRule(f, { direction: rule.direction ?? null, rate })}
                        />
                      </>
                    ) : (
                      <>
                        <span className="rows-none">—</span>
                        <span className="rows-none">—</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
      <AddButton
        onPress={() => change([...groups, { name: r.newGroup({ n }), key: null, each: true, fields: [] }])}
      >
        {r.addGroup}
      </AddButton>
    </div>
  );
}

/** A group's name: typed freely, saved when the box is left. A suggested group given back its own name is the
 * suggestion's again (none of the user's). */
function GroupName({ group, onSave }: { group: FieldGroup; onSave: (name: string | null) => void }) {
  const name = say.grid.groups(group);
  const [text, setText] = useState(name);
  return (
    <Field
      label={r.name}
      width="long"
      value={text}
      onChange={setText}
      onBlur={() => {
        const typed = text.trim();
        if (typed && typed !== name) onSave(group.key && typed === t.grid.groups[group.key] ? null : typed);
        else setText(name);
      }}
    />
  );
}
