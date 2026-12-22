import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "react-aria-components";

/** A section's bar, over its table (Grid rows' groups, Comp rules' sections): a chevron button that folds the table
 * away, the section's name, then anything of the section's own at the right (a switch, a button). Folded, the bar
 * is all that shows. */
export function FoldBar({
  open,
  onToggle,
  label,
  title,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  /** The chevron's name, read aloud and on hover: what pressing it does. */
  label: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={open ? "fold-bar" : "fold-bar shut"}>
      <Button className="tool-button fold-bar-x" aria-expanded={open} aria-label={label} onPress={onToggle}>
        <ChevronRight aria-hidden="true" size="1em" className="disclose-icon" />
      </Button>
      {title}
      {children && <span className="fold-bar-grow" />}
      {children}
    </div>
  );
}
