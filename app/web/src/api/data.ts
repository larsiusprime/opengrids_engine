/** A project's data (data.py): the summary, and the calls that bring each source in, take it off and put it back. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { components } from "./schema";

export type DataSummary = components["schemas"]["DataSummary"];
export type FolderInfo = components["schemas"]["FolderInfo"];
export type TableInfo = components["schemas"]["TableInfo"];
export type ChooseModels = components["schemas"]["ChooseModels"];
export type GroupSummary = components["schemas"]["GroupSummary"];
export type ModelSource = components["schemas"]["ModelSource"];
export type ChooseAddresses = components["schemas"]["ChooseAddresses"];
export type Kind = "addresses" | "photos";

const key = (projectId: string) => ["data", projectId] as const;
const path = (projectId: string) => ({ params: { path: { project_id: projectId } } });

export function useData(projectId: string) {
  return useQuery({
    queryKey: key(projectId),
    queryFn: async () => unwrap(await api.GET("/api/projects/{project_id}/data", path(projectId))),
  });
}

/** A change that answers with the new summary: shown at once. Its progress is the screen's own (a Waiting where the
 * source will be), so the corner pill leaves it out. */
function useChange<A>(projectId: string, call: (a: A) => Promise<DataSummary>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    meta: { quiet: true },
    onSuccess: (summary) => {
      qc.setQueryData(key(projectId), summary);
      // Another model, addresses or photos: every grid, search and grouping is made again.
      void qc.invalidateQueries({ queryKey: ["grid", projectId] });
    },
  });
}

export function useInspectFolder(projectId: string) {
  return useMutation({
    mutationFn: async (folder: string) =>
      unwrap(
        await api.POST("/api/projects/{project_id}/data/model/inspect", {
          ...path(projectId),
          body: { folder },
        }),
      ),
    meta: { quiet: true },
  });
}

export function useSetModel(projectId: string) {
  return useChange(projectId, async (body: ChooseModels) =>
    unwrap(await api.PUT("/api/projects/{project_id}/data/model", { ...path(projectId), body })),
  );
}

export function useInspectAddresses(projectId: string) {
  return useMutation({
    mutationFn: async (file: string) =>
      unwrap(
        await api.POST("/api/projects/{project_id}/data/addresses/inspect", {
          ...path(projectId),
          body: { path: file },
        }),
      ),
    meta: { quiet: true },
  });
}

export function useSetAddresses(projectId: string) {
  return useChange(projectId, async (body: ChooseAddresses) =>
    unwrap(await api.PUT("/api/projects/{project_id}/data/addresses", { ...path(projectId), body })),
  );
}

export function useSetPhotos(projectId: string) {
  return useChange(projectId, async (folder: string) =>
    unwrap(await api.PUT("/api/projects/{project_id}/data/photos", { ...path(projectId), body: { folder } })),
  );
}

export function useRemove(projectId: string) {
  return useChange(projectId, async (kind: Kind) =>
    unwrap(
      await api.DELETE("/api/projects/{project_id}/data/{kind}", {
        params: { path: { project_id: projectId, kind } },
      }),
    ),
  );
}

export function useRestore(projectId: string) {
  return useChange(projectId, async (kind: Kind) =>
    unwrap(
      await api.POST("/api/projects/{project_id}/data/{kind}/restore", {
        params: { path: { project_id: projectId, kind } },
      }),
    ),
  );
}

/** Stop bringing in a model: the one before stays. */
export async function stopBringingIn(projectId: string): Promise<void> {
  await api.POST("/api/projects/{project_id}/data/stop", path(projectId));
}

/** The address of a parcel's photo. */
export const photoUrl = (projectId: string, parcelKey: string) =>
  `/api/projects/${encodeURIComponent(projectId)}/photos/${encodeURIComponent(parcelKey)}`;

export type ModelFacts = components["schemas"]["ModelFacts"];
export type Missing = components["schemas"]["Missing"];

/** Go on without street addresses (F2), or take that back. */
export function useSkipAddresses(projectId: string) {
  return useChange(projectId, async (skip: boolean) =>
    unwrap(
      await api.PUT("/api/projects/{project_id}/data/addresses/skip", { ...path(projectId), body: { skip } }),
    ),
  );
}

/** The model's parcels with no street address, asked for when the user wants to see which. */
export function useMissingAddresses(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["data", projectId, "missing"],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}/data/addresses/missing", path(projectId))),
    enabled,
  });
}
