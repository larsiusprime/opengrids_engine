/** How a grid groups its rows (SPEC §6, G4): a Data wizard step. Every field the model uses is in one group; a group
 * shows its fields one row each, or as one row with their adjustments summed. The suggestion comes from the fields'
 * names; the user has the final say. Each change is saved at once. */
import { useState } from "react";
import { type FieldGroup, useGridSetup, useResetGridSetup, useSaveGridSetup } from "../api/grids";
import { AddButton } from "../components/AddButton";
import { SmallButton } from "../components/Buttons";
import { Choice, Field } from "../components/Form";
import { RemoveButton } from "../components/RemoveButton";
import { Seg } from "../components/Seg";
import { Loading } from "../components/Waiting";
import { t } from "../wording";

const r = t.data.rows;

export function GridRows({ projectId }: { projectId: string }) {
  const setup = useGridSetup(projectId);
  if (!setup.data) return <Loading q={setup} qkey={["grid", projectId, "setup"]} doing={t.project.loading} />;
  // Keyed on what's saved, so a reset (or a change made elsewhere) starts the page afresh.
  return (
    <Groups
      key={JSON.stringify(setup.data.groups)}
      projectId={projectId}
      saved={setup.data.saved}
      start={setup.data.groups}
      labels={Object.fromEntries(setup.data.fields.map((f) => [f.name, f.label]))}
    />
  );
}

function Groups({
  projectId,
  saved,
  start,
  labels,
}: {
  projectId: string;
  saved: boolean;
  start: FieldGroup[];
  labels: Record<string, string>;
}) {
  // Shown at once; saved behind it (AGENTS.md).
  const [groups, setGroups] = useState(start);
  const save = useSaveGridSetup(projectId);
  const reset = useResetGridSetup(projectId);
  const change = (next: FieldGroup[]) => {
    setGroups(next);
    save.mutate(next);
  };
  const options = groups.map((g, i) => [String(i), g.name] as const);
  const move = (field: string, to: number) =>
    change(
      groups.map((g, i) => ({
        ...g,
        fields: i === to ? [...g.fields, field] : g.fields.filter((f) => f !== field),
      })),
    );
  const names = new Set(groups.map((g) => g.name));
  let n = groups.length + 1;
  while (names.has(r.newGroup({ n }))) n += 1;
  return (
    <div className="rows-setup">
      <p className="data-from">
        {saved ? r.yours : r.suggested}{" "}
        {saved && <SmallButton onPress={() => reset.mutate(undefined)}>{r.reset}</SmallButton>}
      </p>
      {save.error && <p className="data-why">{save.error.message}</p>}
      {groups.map((g, i) => (
        <section className="rows-group" key={g.name} aria-label={g.name}>
          <div className="rows-head">
            <GroupName
              name={g.name}
              onSave={(name) => change(groups.map((x, j) => (j === i ? { ...x, name } : x)))}
            />
            <Seg
              label={g.name}
              value={g.each ? "each" : "total"}
              options={[
                ["each", r.each],
                ["total", r.total],
              ]}
              onChange={(v) => change(groups.map((x, j) => (j === i ? { ...x, each: v === "each" } : x)))}
            />
            <span className="rows-count">{r.fields({ n: g.fields.length })}</span>
            {g.fields.length === 0 && groups.length > 1 && (
              <RemoveButton what={g.name} onPress={() => change(groups.filter((_, j) => j !== i))} />
            )}
          </div>
          {g.fields.length === 0 ? (
            <p className="data-note">{r.empty}</p>
          ) : (
            <ul className="rows-fields">
              {g.fields.map((f) => (
                <li key={f}>
                  <span className="rows-label">{labels[f] ?? f}</span>
                  <Choice
                    label={r.moveTo({ field: labels[f] ?? f })}
                    hideLabel
                    value={String(i)}
                    options={options}
                    onChange={(v) => move(f, Number(v))}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <AddButton onPress={() => change([...groups, { name: r.newGroup({ n }), each: true, fields: [] }])}>
        {r.addGroup}
      </AddButton>
    </div>
  );
}

/** A group's name: typed freely, saved when the box is left. */
function GroupName({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(name);
  return (
    <Field
      label={r.name}
      width="long"
      value={text}
      onChange={setText}
      onBlur={() => {
        if (text.trim() && text.trim() !== name) onSave(text.trim());
        else setText(name);
      }}
    />
  );
}
