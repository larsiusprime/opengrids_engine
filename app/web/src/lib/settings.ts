/** Opening Settings from anywhere (the plate's gear, File › Settings…, Ctrl+,): App shows the dialog. */

export type SettingsSection = "display" | "projects";

const listeners = new Set<(section: SettingsSection) => void>();

export function openSettings(section: SettingsSection = "display"): void {
  for (const listener of listeners) listener(section);
}

export function onOpenSettings(handler: (section: SettingsSection) => void): () => void {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}
