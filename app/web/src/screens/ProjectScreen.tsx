import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { api, unwrap } from "../api/client";
import { useData } from "../api/data";
import { OakBand } from "../components/OakBand";
import { TabStrip } from "../components/TabStrip";
import { Loading } from "../components/Waiting";
import { desktop } from "../desktop";
import { t } from "../wording";
import { DataWizard, rememberStep } from "./DataWizard";
import { GridTab } from "./GridTab";

type TabId = "grid" | "data";

/** A project: its grids and its data, as two folder tabs (SPEC.md §6, G1). It opens on Grid if it has a model, on
 * Data if not; after that the tab changes only when the user changes it, and is kept for the session. */
export function ProjectScreen({ projectId }: { projectId: string }) {
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}", { params: { path: { project_id: projectId } } })),
  });
  const data = useData(projectId);
  const name = project.data?.name;
  useEffect(() => {
    if (name) desktop.setContext(t.project.title({ name }), projectId);
  }, [name, projectId]);
  const store = `oakshield.tab.${projectId}`;
  const [chosen, setChosen] = useState<TabId | null>(() => sessionStorage.getItem(store) as TabId | null);
  const open = (tab: TabId) => {
    sessionStorage.setItem(store, tab);
    setChosen(tab);
  };

  const summary = data.data;
  // Decided once, when the project's data is first in: bringing a model in later doesn't move the user off Data.
  if (chosen === null && summary) open(summary.groups.length ? "grid" : "data");
  if (!project.data) return <Loading q={project} qkey={["project", projectId]} doing={t.project.opening} />;
  const selected: TabId = chosen ?? "data";
  return (
    <div className="project">
      <h1 className="visually-hidden">{project.data.name}</h1>
      <OakBand page={{ kind: "project", id: projectId, name: project.data.name }} />
      <Tabs className="folder-tabs" selectedKey={selected} onSelectionChange={(k) => open(k as TabId)}>
        <TabStrip selected={selected}>
          <TabList className="folder-tab-list" aria-label={project.data.name}>
            <Tab id="grid" className="folder-tab">
              {t.project.tabs.grid}
            </Tab>
            <Tab id="data" className="folder-tab">
              {t.project.tabs.data}
            </Tab>
          </TabList>
        </TabStrip>
        <TabPanel id="grid" className="folder-panel">
          {summary ? (
            <GridTab
              projectId={projectId}
              summary={summary}
              toData={(step) => {
                if (step) rememberStep(projectId, step);
                open("data");
              }}
            />
          ) : (
            <Loading q={data} qkey={["data", projectId]} doing={t.project.opening} sheet />
          )}
        </TabPanel>
        <TabPanel id="data" className="folder-panel">
          {summary ? (
            <DataWizard projectId={projectId} summary={summary} onFind={() => open("grid")} />
          ) : (
            <Loading q={data} qkey={["data", projectId]} doing={t.project.opening} sheet />
          )}
        </TabPanel>
      </Tabs>
    </div>
  );
}
