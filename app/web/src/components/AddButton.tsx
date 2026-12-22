import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button, type ButtonProps } from "react-aria-components";

/** The one way to add something (a file, a field, a test, a group, a step…): a button with a plus, its words
 * "Add …" without a "+" of their own. It opens what it adds (a menu, a popover, a new row) or adds it at once.
 * Always at the right, after what it adds to, its right edge lined up with the − buttons that take things away
 * again; a row of buttons after a list is `.add-row` instead. */
export function AddButton({
  children,
  primary = false,
  ...props
}: Omit<ButtonProps, "className" | "children"> & { children: ReactNode; primary?: boolean }) {
  const classes = ["button", primary ? "button-primary" : "", "add-button"];
  return (
    <Button {...props} className={classes.filter(Boolean).join(" ")}>
      <Plus aria-hidden="true" size="1em" />
      {children}
    </Button>
  );
}
