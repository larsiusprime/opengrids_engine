import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Commands from the menus, sent by oakshield/menus.py: its PAGE_COMMANDS, then "display" (the View settings
 * changed). Open recent sends "open-project:<id>".
 */
export const MENU_COMMANDS = [
  "new-project",
  "show-folder",
  "close-project",
  "about",
  "settings",
  "display",
] as const;
export type MenuCommand = (typeof MENU_COMMANDS)[number] | { open: string };

declare global {
  interface Window {
    oakshieldMenu?: (command: string) => void;
  }
}

/** Handle menu commands while mounted. */
export function useMenu(handler: (command: MenuCommand) => void): void {
  const latest = useRef(handler);
  useLayoutEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    window.oakshieldMenu = (command) => {
      const project = /^open-project:([a-z0-9-]+)$/.exec(command)?.[1];
      if (project) latest.current({ open: project });
      else if ((MENU_COMMANDS as readonly string[]).includes(command)) latest.current(command as MenuCommand);
    };
    return () => {
      delete window.oakshieldMenu;
    };
  }, []);
}
