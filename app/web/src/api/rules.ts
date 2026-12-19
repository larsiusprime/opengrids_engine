/** A model group's rules (rules.py): its comp rules and field rules, set in Setup (SPEC D21). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { components } from "./schema";

export type CompRules = components["schemas"]["CompRules-Output"];
export type Band = components["schemas"]["Band-Output"];
export type RulesView = components["schemas"]["RulesView"];
export type FieldRule = components["schemas"]["FieldRule-Output"];
export type FieldRulesView = components["schemas"]["FieldRulesView"];

const path = (projectId: string, group: string) => ({ params: { path: { project_id: projectId, group } } });

export function useRules(projectId: string, group: string) {
  return useQuery({
    queryKey: ["rules", projectId, group],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}/rules/{group}", path(projectId, group))),
  });
}

/** A change to the rules: shown at once; every grid in the group is made again when next opened. */
function useRulesChange<A, R>(projectId: string, group: string, key: string[], call: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    meta: { quiet: true },
    onSuccess: (view) => {
      qc.setQueryData(key, view);
      void qc.invalidateQueries({ queryKey: ["grid", projectId, group, "parcel"] });
    },
  });
}

export function useSaveRules(projectId: string, group: string) {
  return useRulesChange(projectId, group, ["rules", projectId, group], async (rules: CompRules) =>
    unwrap(
      await api.PUT("/api/projects/{project_id}/rules/{group}", { ...path(projectId, group), body: rules }),
    ),
  );
}

export function useResetRules(projectId: string, group: string) {
  return useRulesChange(projectId, group, ["rules", projectId, group], async (_: undefined) =>
    unwrap(await api.DELETE("/api/projects/{project_id}/rules/{group}", path(projectId, group))),
  );
}

export function useFieldRules(projectId: string, group: string) {
  return useQuery({
    queryKey: ["rules", projectId, group, "fields"],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}/rules/{group}/fields", path(projectId, group))),
  });
}

export function useSaveFieldRules(projectId: string, group: string) {
  return useRulesChange(
    projectId,
    group,
    ["rules", projectId, group, "fields"],
    async (fields: Record<string, FieldRule>) =>
      unwrap(
        await api.PUT("/api/projects/{project_id}/rules/{group}/fields", {
          ...path(projectId, group),
          body: { fields },
        }),
      ),
  );
}
