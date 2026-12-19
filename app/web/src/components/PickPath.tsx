/** A folder or a file to bring in: the window's own dialog, or, in a browser, its path typed. */
import { useState } from "react";
import { Button } from "react-aria-components";
import { desktop, useCanPickFile } from "../desktop";
import { t } from "../wording";
import { AddButton } from "./AddButton";
import { TipOn } from "./Tip";

const d = t.data;

export function PickPath({
  kind,
  label,
  onPath,
  button,
}: {
  kind: "folder" | "file";
  label: string;
  onPath: (path: string) => void;
  /** The button, if not an Add button: Load… on the projects page. */
  button?: (onPress?: () => void, disabled?: boolean) => React.ReactElement;
}) {
  const canPick = useCanPickFile();
  const [typed, setTyped] = useState("");
  const pick = async () => {
    const path = kind === "folder" ? await desktop.pickFolder() : await desktop.pickFile();
    if (path) onPath(path);
  };
  if (canPick) return button ? button(pick) : <AddButton onPress={pick}>{label}</AddButton>;
  return (
    <form
      className="data-path"
      onSubmit={(e) => {
        e.preventDefault();
        if (typed.trim()) onPath(typed.trim());
      }}
    >
      <TipOn text={d.noPicker}>
        {button ? button(undefined, true) : <AddButton isDisabled>{label}</AddButton>}
      </TipOn>
      <span className="entry-slot-or">{d.orPath}</span>
      <input
        className="input data-path-input"
        aria-label={d.path}
        placeholder={d.path}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      <Button type="submit" className="button" isDisabled={!typed.trim()}>
        {d.use}
      </Button>
    </form>
  );
}
