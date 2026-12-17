import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, unwrap } from "../api/client";
import { useData } from "../api/data";
import { OakBand } from "../components/OakBand";
import { Loading } from "../components/Waiting";
import { desktop } from "../desktop";
import { t } from "../wording";
import { ProjectData } from "./ProjectData";

/** A project: its name and its data (SPEC.md, step 3). Its grids come next (step 4). */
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

  return (
    <>
      <OakBand page={{ kind: "project", id: projectId, name: name ?? "…" }} />
      <div className="home">
        {project.data ? (
          <section className="panel" aria-labelledby="project-title">
            <header className="panel-head">
              <h1 id="project-title">{project.data.name}</h1>
            </header>
            {data.data ? (
              <ProjectData projectId={projectId} summary={data.data} />
            ) : (
              <Loading q={data} qkey={["data", projectId]} doing={t.project.opening} sheet />
            )}
          </section>
        ) : (
          <Loading q={project} qkey={["project", projectId]} doing={t.project.opening} />
        )}
      </div>
    </>
  );
}
