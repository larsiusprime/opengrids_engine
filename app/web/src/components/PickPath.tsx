/** A folder or a file to bring in, from the window's own dialog. Nobody types a path: in a plain browser (no
 * window, no dialog) the button is off and says why. */
import { desktop, useCanPickFile } from "../desktop";
import { t } from "../wording";
import { AddButton } from "./AddButton";
import { TipOn } from "./Tip";

export function PickPath({
  kind,
  label,
  onPath,
  button,
}: {
  /** project: a project's oakshield.json (Load…). */
  kind: "folder" | "file" | "project";
  label: string;
  onPath: (path: string) => void;
  /** The button, if not an Add button: Load… on the projects page. */
  button?: (onPress?: () => void, disabled?: boolean) => React.ReactElement;
}) {
  const canPick = useCanPickFile();
  const pick = async () => {
    const path =
      kind === "folder"
        ? await desktop.pickFolder()
        : kind === "project"
          ? await desktop.pickProject()
          : await desktop.pickFile();
    if (path) onPath(path);
  };
  if (canPick) return button ? button(pick) : <AddButton onPress={pick}>{label}</AddButton>;
  return (
    <TipOn text={t.data.noPicker}>
      {button ? button(undefined, true) : <AddButton isDisabled>{label}</AddButton>}
    </TipOn>
  );
}
