/** The projects page (SPEC §6, G0): two oak boards at the top, New project (Create) and Import existing (Load…, a
 * project folder from elsewhere, opened where it is); under them, on oak too, the projects, the most recently
 * opened first. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, FolderOpen, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  Heading,
  Input,
  Label,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
  SearchField,
} from "react-aria-components";
import { api, type Project, unwrap } from "../api/client";
import type { components } from "../api/schema";
import { OakBand } from "../components/OakBand";
import { PickPath } from "../components/PickPath";
import { inProject, navigate } from "../lib/route";
import { t } from "../wording";

type Entry = components["schemas"]["ProjectEntry"];
const h = t.home;
/** With more projects than this, a box filters them by name. */
const FILTER_FROM = 10;

export function HomeScreen() {
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: async () => unwrap(await api.GET("/api/projects")),
  });
  const [q, setQ] = useState("");
  const all = projects.data ?? [];
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((p) => words.every((w) => p.name.toLowerCase().includes(w)));

  return (
    <>
      <OakBand page={{ kind: "projects" }} />
      <div className="home-page">
        <h1 className="visually-hidden">{t.appTitle}</h1>
        <div className="home-start">
          <section className="board" aria-labelledby="new-title">
            <div className="board-sheet start-card">
              <h2 id="new-title">{h.newTitle}</h2>
              <Button
                className="button button-primary start-button"
                onPress={() => navigate({ name: "new" })}
              >
                {h.create}
              </Button>
            </div>
          </section>
          <section className="board" aria-labelledby="load-title">
            <div className="board-sheet start-card">
              <h2 id="load-title">{h.loadTitle}</h2>
              <LoadExisting />
            </div>
          </section>
        </div>
        <section className="board" aria-labelledby="projects-title">
          <div className="board-sheet home-list">
            <header className="home-list-head">
              <h2 id="projects-title">{h.projectsTitle}</h2>
              {all.length > FILTER_FROM && (
                <SearchField className="home-filter" value={q} onChange={setQ} aria-label={h.filter}>
                  <Input className="input" placeholder={h.filter} />
                </SearchField>
              )}
            </header>
            {projects.data?.length === 0 && <p className="empty">{h.noProjects}</p>}
            {all.length > 0 && shown.length === 0 && <p className="empty">{h.noMatch({ q: q.trim() })}</p>}
            <ul className="home-rows">
              {shown.map((p) => (
                <ProjectRow key={p.id} project={p} />
              ))}
            </ul>
          </div>
        </section>
      </div>
    </>
  );
}

/** Load…: the window's file dialog, to pick the project's oakshield.json; then the project opens where it is. */
function LoadExisting() {
  const load = useMutation({
    mutationFn: async (folder: string) => unwrap(await api.POST("/api/projects/load", { body: { folder } })),
    onSuccess: (p) => inProject(p.id),
  });
  return (
    <>
      <PickPath
        kind="project"
        label={h.load}
        onPath={(folder) => load.mutate(folder)}
        button={(onPress, disabled) => (
          <Button
            className="button start-button"
            isDisabled={disabled || load.isPending}
            onPress={() => onPress?.()}
          >
            {h.load}
          </Button>
        )}
      />
      {load.error && (
        <p className="error" role="alert">
          {load.error.message}
        </p>
      )}
    </>
  );
}

function ProjectRow({ project: p }: { project: Entry }) {
  const [deleting, setDeleting] = useState(false);
  const show = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST("/api/projects/{project_id}/show-in-folder", {
          params: { path: { project_id: p.id } },
        }),
      ),
  });
  return (
    <li className="home-row">
      <div className="home-row-main">
        <span className="home-row-name">{p.name}</span>
        <span className="home-row-meta">{h.counts({ lists: p.lists, accounts: p.accounts })}</span>
        {show.error && (
          <p className="error" role="alert">
            {show.error.message}
          </p>
        )}
      </div>
      <span className="home-row-when">
        {p.opened ? h.opened({ date: p.opened }) : h.created({ date: p.created_at.slice(0, 10) })}
      </span>
      <Button className="button" onPress={() => inProject(p.id)}>
        {h.open}
      </Button>
      <MenuTrigger>
        <Button className="button home-more" aria-label={h.more({ name: p.name })}>
          <Ellipsis aria-hidden="true" size="1em" />
        </Button>
        <Popover className="popover" placement="bottom end">
          <Menu className="menu" onAction={(k) => (k === "show" ? show.mutate() : setDeleting(true))}>
            <MenuItem id="show" className="menu-item" textValue={h.showInFolder}>
              <FolderOpen aria-hidden="true" size="1em" /> {h.showInFolder}
            </MenuItem>
            <MenuItem id="delete" className="menu-item" textValue={h.delete}>
              <Trash2 aria-hidden="true" size="1em" /> {h.delete}
            </MenuItem>
          </Menu>
        </Popover>
      </MenuTrigger>
      <DeleteProject project={p} isOpen={deleting} onClose={() => setDeleting(false)} />
    </li>
  );
}

/** Delete sends the project folder to the Recycle Bin, after saying where it is. */
function DeleteProject({
  project,
  isOpen,
  onClose,
}: {
  project: Project;
  isOpen: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  return (
    <ModalOverlay
      className="modal-overlay"
      isDismissable
      isOpen={isOpen}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal className="modal">
        <Dialog className="modal-body" role="alertdialog">
          <DeleteBody
            project={project}
            close={onClose}
            onDeleted={() => void queryClient.invalidateQueries({ queryKey: ["projects"] })}
          />
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function DeleteBody({
  project,
  close,
  onDeleted,
}: {
  project: Project;
  close: () => void;
  onDeleted: () => void;
}) {
  const disk = useQuery({
    queryKey: ["disk", project.id],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/projects/{project_id}/disk", { params: { path: { project_id: project.id } } }),
      ),
  });
  const remove = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.DELETE("/api/projects/{project_id}", { params: { path: { project_id: project.id } } }),
      ),
    onSuccess: () => {
      close();
      onDeleted();
    },
  });
  const d = t.deleteProject;
  return (
    <>
      <Heading slot="title" className="modal-title">
        {d.title({ name: project.name })}
      </Heading>
      <Label className="visually-hidden">{d.title({ name: project.name })}</Label>
      <p className={disk.data ? "mono" : ""}>{disk.data ? disk.data.folder : d.measuring}</p>
      {remove.error && (
        <p className="error" role="alert">
          {remove.error.message}
        </p>
      )}
      <div className="form-actions">
        <Button
          className="button button-danger"
          isDisabled={!disk.data || remove.isPending}
          onPress={() => remove.mutate()}
        >
          <Trash2 aria-hidden="true" size="1em" />
          {d.confirm}
        </Button>
        <Button className="button" onPress={close} autoFocus>
          {d.cancel}
        </Button>
      </div>
    </>
  );
}
