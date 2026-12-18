/** Which model group a screen is working in (SPEC D12): kept for the session per project, shared by the Grid tab and
 * the Data wizard's Grid rows step; the project's first group until one is chosen. */
import { useState } from "react";
import type { DataSummary } from "../api/data";

export function useModelGroup(
  projectId: string,
  summary: DataSummary,
): [string | null, (group: string) => void] {
  const store = `oakshield.group.${projectId}`;
  const [chosen, setChosen] = useState<string | null>(() => sessionStorage.getItem(store));
  const have = summary.groups.map((g) => g.model.model_group);
  const group = chosen && have.includes(chosen) ? chosen : (have[0] ?? null);
  return [
    group,
    (g: string) => {
      sessionStorage.setItem(store, g);
      setChosen(g);
    },
  ];
}
