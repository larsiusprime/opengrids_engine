/** Where the app is: the address after # (#/, #/new, #/projects/<id>…), read and written here only. Screens move
 * with navigate; App follows the address (parseHash).
 *
 * In a project (SPEC §6): its home (#/projects/<id>), its setup (…/setup, …/setup/<step> with that step open), a
 * parcel's grid (…/parcel/<group>/<key>), and a protest list (…/lists/<list>, …/lists/<list>/<group>/<key>). */

export type View =
  | { kind: "home" }
  | { kind: "setup"; step?: string }
  | { kind: "parcel"; group: string; key: string }
  | { kind: "list"; list: string; group?: string; key?: string };

export type Route = { name: "home" } | { name: "new" } | { name: "project"; id: string; view: View };

const enc = encodeURIComponent;

function viewOf(parts: string[]): View {
  const [kind, a, b, c] = parts;
  if (kind === "setup") return a ? { kind: "setup", step: a } : { kind: "setup" };
  if (kind === "parcel" && a && b) return { kind: "parcel", group: a, key: b };
  if (kind === "lists" && a)
    return b && c ? { kind: "list", list: a, group: b, key: c } : { kind: "list", list: a };
  return { kind: "home" };
}

export function parseHash(hash: string): Route {
  if (hash === "#/new") return { name: "new" };
  const match = /^#\/projects\/([a-z0-9-]+)((?:\/[^/]+)*)\/?$/.exec(hash);
  if (!match?.[1]) return { name: "home" };
  let parts: string[];
  try {
    parts = (match[2] ?? "").split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    parts = [];
  }
  return { name: "project", id: match[1], view: viewOf(parts) };
}

export function hashOf(route: Route): string {
  if (route.name === "new") return "#/new";
  if (route.name === "home") return "#/";
  const base = `#/projects/${route.id}`;
  const v = route.view;
  if (v.kind === "setup") return v.step ? `${base}/setup/${enc(v.step)}` : `${base}/setup`;
  if (v.kind === "parcel") return `${base}/parcel/${enc(v.group)}/${enc(v.key)}`;
  if (v.kind === "list")
    return v.group && v.key
      ? `${base}/lists/${enc(v.list)}/${enc(v.group)}/${enc(v.key)}`
      : `${base}/lists/${enc(v.list)}`;
  return base;
}

export function navigate(route: Route): void {
  window.location.hash = hashOf(route);
}

/** Somewhere in a project. */
export function inProject(id: string, view: View = { kind: "home" }): void {
  navigate({ name: "project", id, view });
}
