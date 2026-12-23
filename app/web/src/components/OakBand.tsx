/** The top of every screen: the box's lid, polished oak with brass on it. At its left, brass buttons: ⌂ back to the
 * projects (in a project or New project) and ⚙ Settings; then the plate, which says where you are: OAK Shield, New
 * project, or the project's name (and the protest list open in it). A project's own buttons (Setup, Present) sit at
 * the right. No text sits on the bare wood: what's said is on the plate or a button. */
import { House, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "react-aria-components";
import { navigate } from "../lib/route";
import { openSettings } from "../lib/settings";
import { t } from "../wording";

const n = t.nav;

export type Page =
  | { kind: "projects" }
  | { kind: "new" }
  | { kind: "project"; name: string; sub?: string | null; right?: ReactNode };

export function OakBand({ page }: { page: Page }) {
  return (
    <header className="oak-nav">
      <div className="oak-tools">
        {page.kind !== "projects" && (
          <Button className="oak-btn" aria-label={n.home} onPress={() => navigate({ name: "home" })}>
            <House aria-hidden="true" size="1.05em" />
          </Button>
        )}
        <Button className="oak-btn oak-btn-gear" aria-label={n.settings} onPress={() => openSettings()}>
          <Settings aria-hidden="true" size="1.05em" />
        </Button>
      </div>
      <nav className="plate" aria-label={n.label}>
        <span className="plate-title" aria-current="page">
          {page.kind === "projects" ? t.appTitle : page.kind === "new" ? n.newProject : page.name}
          {page.kind === "project" && page.sub && (
            <span className="plate-sub">{n.sub({ name: page.sub })}</span>
          )}
        </span>
      </nav>
      {page.kind === "project" && page.right && <div className="oak-right">{page.right}</div>}
    </header>
  );
}
