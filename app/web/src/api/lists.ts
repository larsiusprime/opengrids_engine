/** A project's protest lists (protests.py): an agent's accounts, brought in from their file. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { components } from "./schema";

export type ListEntry = components["schemas"]["ListEntry"];
export type ListView = components["schemas"]["ListView"];
export type ListFile = components["schemas"]["ListFile"];
export type Account = components["schemas"]["Account"];

const path = (projectId: string) => ({ params: { path: { project_id: projectId } } });
const one = (projectId: string, listId: string) => ({
  params: { path: { project_id: projectId, list_id: listId } },
});

export function useLists(projectId: string) {
  return useQuery({
    queryKey: ["lists", projectId],
    queryFn: async () => unwrap(await api.GET("/api/projects/{project_id}/lists", path(projectId))),
  });
}

export function useList(projectId: string, listId: string) {
  return useQuery({
    queryKey: ["lists", projectId, listId],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}/lists/{list_id}", one(projectId, listId))),
  });
}

/** The file's columns, and the one whose IDs match the most parcels. */
export function useInspectList(projectId: string) {
  return useMutation({
    mutationFn: async (file: string) =>
      unwrap(
        await api.POST("/api/projects/{project_id}/lists/inspect", {
          ...path(projectId),
          body: { path: file },
        }),
      ),
    meta: { quiet: true },
  });
}

/** Any change to the lists: the lists (and the projects page's counts) are fetched again. */
function useListChange<A, R>(projectId: string, call: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    meta: { quiet: true },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["lists", projectId] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useAddList(projectId: string) {
  return useListChange(projectId, async (body: components["schemas"]["AddList"]) =>
    unwrap(await api.POST("/api/projects/{project_id}/lists", { ...path(projectId), body })),
  );
}

export function useRenameList(projectId: string) {
  return useListChange(projectId, async ({ id, name }: { id: string; name: string }) =>
    unwrap(
      await api.PATCH("/api/projects/{project_id}/lists/{list_id}", {
        ...one(projectId, id),
        body: { name },
      }),
    ),
  );
}

export function useRemoveList(projectId: string) {
  return useListChange(projectId, async (id: string) =>
    unwrap(await api.DELETE("/api/projects/{project_id}/lists/{list_id}", one(projectId, id))),
  );
}

export function useRestoreList(projectId: string) {
  return useListChange(projectId, async (id: string) =>
    unwrap(await api.POST("/api/projects/{project_id}/lists/{list_id}/restore", one(projectId, id))),
  );
}
