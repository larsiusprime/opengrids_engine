/** Wording that needs code before its message: a list joined, a case changed, a number worked out or rounded, a
 * choice between messages. The words are all in en.json; this only picks the message and works out its arguments.
 * Each keeps the place and the arguments it had in `t`, so `say.x.y(n, what)`. */
import { t } from "./catalog";

/** "spatial_lag_floor_area_ratio" → "Spatial lag floor area ratio": a column's own name, readable. */
const readable = (name: string) => {
  const words = name.replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

type RowGroup = { name: string | null; key: keyof typeof t.grid.groups | null };

export const say = {
  fields: {
    /** A field's name on screen: the catalog's, else its column's, made readable. */
    names: (name: string) => t.fields.names[name] ?? readable(name),
  },
  models: {
    /** A model's name on screen: the catalog's, else the folder OpenAVMKit gave it. */
    names: (id: string) => t.models.names[id] ?? id,
  },
  grid: {
    /** A grid's row group: the user's name for it, else the suggested group's. */
    groups: (g: RowGroup) => g.name ?? (g.key ? t.grid.groups[g.key] : ""),
    /** The row groups' names, one after another: "House and lot · Location and surroundings". */
    groupList: (groups: RowGroup[]) =>
      groups.map((g) => say.grid.groups(g)).reduce((first, second) => t.format.then({ first, second })),
  },
} as const;
