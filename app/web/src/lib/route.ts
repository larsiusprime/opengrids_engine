/** Where the app is: the address after # (#/, #/new, #/projects/<id>), read and written here only. Screens move
 * with navigate; App follows the address (parseHash). */

export type Route = { name: "home" } | { name: "new" } | { name: "project"; id: string };

export function parseHash(hash: string): Route {
  if (hash === "#/new") return { name: "new" };
  const match = /^#\/projects\/([a-z0-9-]+)\/?$/.exec(hash);
  return match?.[1] ? { name: "project", id: match[1] } : { name: "home" };
}

export function hashOf(route: Route): string {
  if (route.name === "project") return `#/projects/${route.id}`;
  return route.name === "new" ? "#/new" : "#/";
}

export function navigate(route: Route): void {
  window.location.hash = hashOf(route);
}
