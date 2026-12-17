import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, unwrap } from "../api/client";
import { OakBand } from "../components/OakBand";
import { Loading } from "../components/Waiting";
import { desktop } from "../desktop";
import { t } from "../wording";

/** A project. For now only its name: bringing in its data comes next (SPEC.md, step 3). */
export function ProjectScreen({ projectId }: { projectId: string }) {
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}", { params: { path: { project_id: projectId } } })),
  });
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
            <p className="empty">{t.project.noData}</p>
          </section>
        ) : (
          <Loading q={project} qkey={["project", projectId]} doing={t.project.opening} />
        )}
      </div>
    </>
  );
}
