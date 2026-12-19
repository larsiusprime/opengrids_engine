/** One parcel's grid (grids.py): finding the subject, the grid, and how its rows are grouped. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { components } from "./schema";

export type Grid = components["schemas"]["Grid"];
export type GridGroup = components["schemas"]["Group"];
export type GridRow = components["schemas"]["Row"];
export type Match = components["schemas"]["Match"];
export type FieldGroup = components["schemas"]["FieldGroup-Output"];
export type GridSetupView = components["schemas"]["GridSetupView"];

const path = (projectId: string, group: string) => ({ params: { path: { project_id: projectId, group } } });

function findQuery(projectId: string, group: string, query: string) {
  return {
    queryKey: ["grid", projectId, group, "find", query],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/projects/{project_id}/grid/{group}/find", {
          params: { path: { project_id: projectId, group }, query: { q: query } },
        }),
      ),
  };
}

/** The parcels whose ID or address holds what's typed. The last answer stays up while the next is fetched. */
export function useFind(projectId: string, group: string, q: string) {
  const query = q.trim();
  return useQuery({
    ...findQuery(projectId, group, query),
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
    meta: { quiet: true },
  });
}

/** The matches for what's typed now: the ones shown if they're in, else as soon as they are (Enter, typed fast). */
export function useFindNow(projectId: string, group: string) {
  const qc = useQueryClient();
  return (q: string) => qc.fetchQuery(findQuery(projectId, group, q.trim()));
}

export function useGrid(projectId: string, group: string, key: string | null) {
  return useQuery({
    queryKey: ["grid", projectId, group, "parcel", key],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/projects/{project_id}/grid/{group}/parcel/{key}", {
          params: { path: { project_id: projectId, group, key: key ?? "" } },
        }),
      ),
    enabled: key !== null,
    retry: false,
  });
}

export function useGridSetup(projectId: string, group: string) {
  return useQuery({
    queryKey: ["grid", projectId, group, "setup"],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}/grid/{group}/setup", path(projectId, group))),
  });
}

/** A change to the grouping: shown at once; the grids made before it are made again when next opened. */
function useSetupChange<A>(projectId: string, group: string, call: (a: A) => Promise<GridSetupView>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    meta: { quiet: true },
    onSuccess: (setup) => {
      qc.setQueryData(["grid", projectId, group, "setup"], setup);
      void qc.invalidateQueries({ queryKey: ["grid", projectId, group, "parcel"] });
    },
  });
}

export function useSaveGridSetup(projectId: string, group: string) {
  return useSetupChange(projectId, group, async (groups: FieldGroup[]) =>
    unwrap(
      await api.PUT("/api/projects/{project_id}/grid/{group}/setup", {
        ...path(projectId, group),
        body: { groups },
      }),
    ),
  );
}

export function useResetGridSetup(projectId: string, group: string) {
  return useSetupChange(projectId, group, async (_: undefined) =>
    unwrap(await api.DELETE("/api/projects/{project_id}/grid/{group}/setup", path(projectId, group))),
  );
}
