/** A project (SPEC §6): the lid says which project (and list) is open, with Setup and Present at its right; under it,
 * the view the address names: the project's home, its setup, a parcel's grid, or a protest list. A project without a
 * model opens on its setup. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Presentation, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "react-aria-components";
import { api, unwrap } from "../api/client";
import { useData } from "../api/data";
import { useList } from "../api/lists";
import { OakBand } from "../components/OakBand";
import { TipOn } from "../components/Tip";
import { Loading } from "../components/Waiting";
import { desktop } from "../desktop";
import { inProject, type View } from "../lib/route";
import { t } from "../wording";
import { FindParcel, ParcelGrid, Present } from "./Grid";
import { ListScreen } from "./ListScreen";
import { byIdOnly, ProjectHome } from "./ProjectHome";
import { isKey, Setup } from "./Setup";

const n = t.nav;

export function ProjectScreen({ projectId, view }: { projectId: string; view: View }) {
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () =>
      unwrap(await api.GET("/api/projects/{project_id}", { params: { path: { project_id: projectId } } })),
  });
  const data = useData(projectId);
  const name = project.data?.name;
  const queryClient = useQueryClient();
  const opened = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST("/api/projects/{project_id}/opened", { params: { path: { project_id: projectId } } }),
      ),
    meta: { quiet: true },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });
  const markOpened = opened.mutate;
  useEffect(() => markOpened(), [markOpened]);
  useEffect(() => {
    if (name) desktop.setContext(t.project.title({ name }), projectId);
  }, [name, projectId]);
  const [presenting, setPresenting] = useState(false);

  const summary = data.data;
  const has = !!summary?.groups.length;
  // Without a model there's nothing to find or list yet: the project opens on its setup.
  const shown: View = summary && !has && view.kind !== "setup" ? { kind: "setup" } : view;
  const at =
    shown.kind === "parcel"
      ? { group: shown.group, key: shown.key }
      : shown.kind === "list" && shown.group && shown.key
        ? { group: shown.group, key: shown.key }
        : null;
  const toRows = () => inProject(projectId, { kind: "setup", step: "rows" });

  if (!project.data) return <Loading q={project} qkey={["project", projectId]} doing={t.project.opening} />;
  const present = (
    <Button className="oak-btn oak-btn-main" isDisabled={!at} onPress={() => setPresenting(true)}>
      <Presentation aria-hidden="true" size="1em" />
      {n.present}
    </Button>
  );
  const right = (
    <>
      <Button
        className="oak-btn oak-btn-main"
        {...(shown.kind === "setup" ? { "aria-current": "page" as const } : {})}
        onPress={() => inProject(projectId, { kind: "setup" })}
      >
        <SlidersHorizontal aria-hidden="true" size="1em" />
        {n.setup}
      </Button>
      {at ? present : <TipOn text={n.presentNone}>{present}</TipOn>}
    </>
  );
  let body: React.ReactNode;
  if (!summary) body = <Loading q={data} qkey={["data", projectId]} doing={t.project.opening} sheet />;
  else if (shown.kind === "setup")
    body = (
      <Setup
        projectId={projectId}
        summary={summary}
        step={isKey(shown.step) ? shown.step : null}
        go={(k) => inProject(projectId, k ? { kind: "setup", step: k } : { kind: "setup" })}
        onFind={() => inProject(projectId)}
      />
    );
  else if (shown.kind === "parcel") {
    const group = shown.group;
    body = (
      <section className="panel home-sheet">
        <ParcelGrid
          key={`${group}/${shown.key}`}
          projectId={projectId}
          group={group}
          parcel={shown.key}
          onRows={toRows}
          tools={
            <FindParcel
              projectId={projectId}
              group={group}
              byIdOnly={byIdOnly(summary, group)}
              size="bar"
              onChoose={(key) => inProject(projectId, { kind: "parcel", group, key })}
            />
          }
        />
      </section>
    );
  } else if (shown.kind === "list")
    body = (
      <ListScreen
        projectId={projectId}
        summary={summary}
        listId={shown.list}
        group={shown.group}
        parcel={shown.key}
        onRows={toRows}
      />
    );
  else body = <ProjectHome projectId={projectId} summary={summary} />;

  return (
    <div className="project">
      <h1 className="visually-hidden">{project.data.name}</h1>
      {shown.kind === "list" ? (
        <ListLid projectId={projectId} name={project.data.name} list={shown.list} right={right} />
      ) : (
        <OakBand page={{ kind: "project", name: project.data.name, right }} />
      )}
      <div className="project-page">{body}</div>
      {presenting && at && (
        <Present
          projectId={projectId}
          group={at.group}
          parcel={at.key}
          onClose={() => setPresenting(false)}
        />
      )}
    </div>
  );
}

/** The lid, with the open list's name on the plate after the project's. */
function ListLid({
  projectId,
  name,
  list,
  right,
}: {
  projectId: string;
  name: string;
  list: string;
  right: React.ReactNode;
}) {
  const entry = useList(projectId, list);
  return <OakBand page={{ kind: "project", name, sub: entry.data?.list.name ?? null, right }} />;
}
