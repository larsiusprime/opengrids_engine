/** The top of every screen: the box's lid, polished oak with brass on it (as OAK Shield has it). At its left, ⚙ Settings,
 * a brass button; then the plate, the app's main navigation: a trail of where you are, Projects › project, each
 * crumb above you a link, the one you're on in bold. A project's crumb opens the list of the others. No text sits
 * on the bare wood: what's said is on the plate. */
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Settings } from "lucide-react";
import { useState } from "react";
import { Button, Menu, MenuItem, MenuTrigger, Popover, Separator } from "react-aria-components";
import { useAppSettings } from "../api/app";
import { api, unwrap } from "../api/client";
import { navigate } from "../lib/route";
import { openSettings } from "../lib/settings";
import { t } from "../wording";
import { StorageLocationDialog } from "./StorageLocation";

const n = t.nav;

export type Page = { kind: "projects" } | { kind: "new" } | { kind: "project"; id: string; name: string };

export function OakBand({ page }: { page: Page }) {
  return (
    <header className="oak-nav">
      <div className="oak-tools">
        <Button className="oak-btn oak-btn-gear" aria-label={n.settings} onPress={() => openSettings()}>
          <Settings aria-hidden="true" size="1.05em" />
        </Button>
      </div>
      <nav className="plate" aria-label={n.label}>
        <ol className="crumbs">
          {page.kind === "projects" ? (
            <ProjectsHere />
          ) : (
            <Crumb>
              <a className="crumb" href="#/">
                {n.projects}
              </a>
            </Crumb>
          )}
          {page.kind === "new" && <Here>{n.newProject}</Here>}
          {page.kind === "project" && <ProjectCrumb page={page} />}
        </ol>
      </nav>
    </header>
  );
}

/** On the projects page, Projects holds the setting for where they're kept. */
function ProjectsHere() {
  const [open, setOpen] = useState(false);
  const settings = useAppSettings();
  return (
    <Crumb>
      <Jump label={n.projects} current title={n.projectsSettings}>
        <Menu className="crumb-list" onAction={() => setOpen(true)}>
          <MenuItem id="where" className="crumb-item" textValue={n.whereKept}>
            <span className="crumb-item-t">
              {n.whereKept}
              {settings.data && <small className="mono">{settings.data.storage_location}</small>}
            </span>
          </MenuItem>
        </Menu>
      </Jump>
      <StorageLocationDialog isOpen={open} onClose={() => setOpen(false)} />
    </Crumb>
  );
}

function Crumb({ children }: { children: React.ReactNode }) {
  return <li className="crumb-li">{children}</li>;
}

function Here({ children }: { children: React.ReactNode }) {
  return (
    <li className="crumb-li">
      <span className="crumb here" aria-current="page">
        {children}
      </span>
    </li>
  );
}

function ProjectCrumb({ page }: { page: Extract<Page, { kind: "project" }> }) {
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: async () => unwrap(await api.GET("/api/projects")),
  });
  return (
    <Crumb>
      <Jump label={page.name} current title={n.projectsHere}>
        <Menu
          className="crumb-list"
          onAction={(k) =>
            k === "*" ? navigate({ name: "home" }) : navigate({ name: "project", id: String(k) })
          }
        >
          {(projects.data ?? []).map((p) => (
            <MenuItem
              key={p.id}
              id={p.id}
              className={p.id === page.id ? "crumb-item on" : "crumb-item"}
              textValue={p.name}
            >
              <span className="crumb-item-t">{p.name}</span>
              <span className="crumb-item-s">{p.id === page.id ? n.here : ""}</span>
            </MenuItem>
          ))}
          <Separator className="crumb-sep" />
          <MenuItem id="*" className="crumb-item" textValue={n.allProjects}>
            {n.allProjects}
          </MenuItem>
        </Menu>
      </Jump>
    </Crumb>
  );
}

/** A crumb that opens the list of the others at its level. The one you're on is in bold. */
function Jump({
  label,
  current,
  title,
  children,
}: {
  label: string;
  current: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <MenuTrigger>
      <Button className={current ? "crumb here jump" : "crumb jump"} aria-label={`${label}: ${title}`}>
        {label}
        <ChevronDown aria-hidden="true" size="0.75em" />
      </Button>
      <Popover className="popover crumb-pop" placement="bottom start" offset={0}>
        {children}
      </Popover>
    </MenuTrigger>
  );
}
