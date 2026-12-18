/** One parcel's grid (grids.py): finding the subject, the grid, and how its rows are grouped. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { components } from "./schema";

export type Grid = components["schemas"]["Grid"];
export type GridGroup = components["schemas"]["Group"];
export type GridRow = components["schemas"]["Row"];
export type Match = components["schemas"]["Match"];
export type FieldGroup = components["schemas"]["FieldGroup"];
export type GridSetupView = components["schemas"]["GridSetupView"];

const path = (projectId: string) => ({ params: { path: { project_id: projectId } } });

function findQuery(projectId: string, query: string) {
  return {
    queryKey: ["grid", projectId, "find", query],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/projects/{project_id}/grid/find", {
          params: { path: { project_id: projectId }, query: { q: query } },
        }),
      ),
  };
}

/** The parcels whose ID or address holds what's typed. The last answer stays up while the next is fetched. */
export function useFind(projectId: string, q: string) {
  const query = q.trim();
  return useQuery({
    ...findQuery(projectId, query),
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
    meta: { quiet: true },
  });
}

/** The matches for what's typed now: the ones shown if they're in, else as soon as they are (Enter, typed fast). */
export function useFindNow(projectId: string) {
  const qc = useQueryClient();
  return (q: string) => qc.fetchQuery(findQuery(projectId, q.trim()));
}

export function useGrid(projectId: string, key: string | null) {
  return useQuery({
    queryKey: ["grid", projectId, "parcel", key],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/projects/{project_id}/grid/{key}", {
          params: { path: { project_id: projectId, key: key ?? "" } },
        }),
      ),
    enabled: key !== null,
    retry: false,
  });
}

export function useGridSetup(projectId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["grid", projectId, "setup"],
    queryFn: async () => unwrap(await api.GET("/api/projects/{project_id}/grid/setup", path(projectId))),
  });
}

/** A change to the grouping: shown at once; the grids made before it are made again when next opened. */
function useSetupChange<A>(projectId: string, call: (a: A) => Promise<GridSetupView>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    meta: { quiet: true },
    onSuccess: (setup) => {
      qc.setQueryData(["grid", projectId, "setup"], setup);
      void qc.invalidateQueries({ queryKey: ["grid", projectId, "parcel"] });
    },
  });
}

export function useSaveGridSetup(projectId: string) {
  return useSetupChange(projectId, async (groups: FieldGroup[]) =>
    unwrap(await api.PUT("/api/projects/{project_id}/grid/setup", { ...path(projectId), body: { groups } })),
  );
}

export function useResetGridSetup(projectId: string) {
  return useSetupChange(projectId, async (_: undefined) =>
    unwrap(await api.DELETE("/api/projects/{project_id}/grid/setup", path(projectId))),
  );
}
