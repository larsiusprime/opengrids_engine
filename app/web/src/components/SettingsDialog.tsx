/** Settings: OAK Shield's own settings on this computer, in one place. Opened from the plate's gear and File ›
 * Settings… (Ctrl+,). Display (density, zoom), then Projects (where they're kept). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  Heading,
  Modal,
  ModalOverlay,
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "react-aria-components";
import { api, unwrap } from "../api/client";
import type { SettingsSection } from "../lib/settings";
import { t } from "../wording";
import { Choice } from "./Form";
import { Seg } from "./Seg";
import { StorageLocation } from "./StorageLocation";

const s = t.settings;
const ZOOMS = [67, 75, 80, 90, 100, 110, 125, 150, 175, 200] as const;

export function SettingsDialog({
  section,
  onSection,
  onClose,
}: {
  /** Open at this section; null: closed. */
  section: SettingsSection | null;
  onSection: (s: SettingsSection) => void;
  onClose: () => void;
}) {
  return (
    <ModalOverlay
      className="modal-overlay"
      isDismissable
      isOpen={section !== null}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal className="modal settings-modal">
        <Dialog className="modal-body">
          <Heading slot="title" className="modal-title">
            {s.title}
          </Heading>
          <Tabs
            className="st-tabs"
            orientation="vertical"
            selectedKey={section ?? "display"}
            onSelectionChange={(k) => onSection(k as SettingsSection)}
          >
            <TabList className="st-list" aria-label={s.sections}>
              <Tab id="display" className="st-tab">
                {s.display}
              </Tab>
              <Tab id="projects" className="st-tab">
                {s.projects}
              </Tab>
            </TabList>
            <TabPanel id="display" className="st-panel">
              <DisplayPane />
            </TabPanel>
            <TabPanel id="projects" className="st-panel">
              <h3 className="st-h">{s.where}</h3>
              <StorageLocation />
            </TabPanel>
          </Tabs>
          <div className="form-actions">
            <Button className="button" onPress={onClose}>
              {s.close}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function DisplayPane() {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["app-settings"],
    queryFn: async () => unwrap(await api.GET("/api/app-settings")),
  });
  const put = useMutation({
    mutationFn: async (display: { density: "default" | "compact" | null; zoom: number }) =>
      unwrap(await api.PUT("/api/app-settings/display", { body: display })),
    onSuccess: (view) => queryClient.setQueryData(["app-settings"], view),
  });
  const d = settings.data?.display;
  if (!d) return null;
  const density = d.density === "compact" ? "compact" : "default";
  return (
    <div className="set-grid st-grid">
      <span className="field-label">{s.density}</span>
      <span className="set-cell">
        <Seg
          label={s.density}
          value={density}
          options={[
            ["default", s.densityDefault],
            ["compact", s.densityCompact],
          ]}
          onChange={(v) => put.mutate({ density: v === "compact" ? "compact" : null, zoom: d.zoom })}
        />
      </span>
      <Choice
        label={s.zoom}
        value={String(d.zoom)}
        options={ZOOMS.map((z) => [String(z), s.zoomLevel({ percent: z })] as const)}
        onChange={(v) => put.mutate({ density: d.density ?? null, zoom: Number(v) })}
      />
      <span className="set-note">{s.displayHint}</span>
    </div>
  );
}
