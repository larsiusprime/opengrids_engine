import { useEffect, useState } from "react";
import { AppMenus } from "./AppMenus";
import { Activity } from "./components/Activity";
import { FailureBar } from "./components/FailureBar";
import { OakFrame } from "./components/OakFrame";
import { SettingsDialog } from "./components/SettingsDialog";
import { UndoToast } from "./components/UndoToast";
import { parseHash, type Route } from "./lib/route";
import { onOpenSettings, type SettingsSection } from "./lib/settings";
import { HomeScreen } from "./screens/HomeScreen";
import { NewProjectScreen } from "./screens/NewProjectScreen";
import { ProjectScreen } from "./screens/ProjectScreen";

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  useEffect(() => onOpenSettings(setSettings), []);

  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return (
    <div className="app">
      <main className="content">
        {route.name === "home" && <HomeScreen />}
        {route.name === "new" && <NewProjectScreen />}
        {route.name === "project" && <ProjectScreen projectId={route.id} view={route.view} />}
      </main>
      <SettingsDialog section={settings} onSection={setSettings} onClose={() => setSettings(null)} />
      <UndoToast />
      <Activity />
      <FailureBar />
      <OakFrame />
      <AppMenus route={route} />
    </div>
  );
}
