/** The parcels opened lately in a project, newest first, kept on this computer (the project's home lists them). */
export type RecentParcel = {
  group: string;
  key: string;
  address: string | null;
  neighborhood: string | null;
  value: number | null;
};

const MOST = 8;
const store = (projectId: string) => `oakshield.recent.${projectId}`;

export function recentParcels(projectId: string): RecentParcel[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(store(projectId)) ?? "[]");
    return Array.isArray(saved) ? (saved as RecentParcel[]) : [];
  } catch {
    return [];
  }
}

export function rememberParcel(projectId: string, p: RecentParcel) {
  const rest = recentParcels(projectId).filter((r) => !(r.group === p.group && r.key === p.key));
  localStorage.setItem(store(projectId), JSON.stringify([p, ...rest].slice(0, MOST)));
}

export function forgetParcels(projectId: string) {
  localStorage.removeItem(store(projectId));
}
