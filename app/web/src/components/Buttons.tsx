import { Trash2, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  Button,
  type ButtonProps,
  Dialog,
  DialogTrigger,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
} from "react-aria-components";
import { t } from "../wording";
import { Tip } from "./Tip";

/* The button family beside .button, .button-primary, AddButton and RemoveButton (style guide, section 1). Every
   one is raised and sinks when pressed: an action looks like a button. */

type Base = Omit<ButtonProps, "className" | "children">;

/** An action beside a line of text: after a check ("Reconcile…"), inside a row ("See rows"), "Options ˅". The same
 * bevel as .button, smaller. */
export function SmallButton({ children, ...props }: Base & { children: ReactNode }) {
  return (
    <Button {...props} className="button button-small">
      {children}
    </Button>
  );
}

/** An icon action: a raised square (show the map, move up, show it larger). With `pressed`, a toggle that stays
 * pressed in while it's on. Its label shows on hover and is read aloud. */
export function ToolButton({
  label,
  pressed,
  plain = false,
  children,
  ...props
}: Omit<Base, "aria-label" | "aria-pressed"> & {
  label: string;
  pressed?: boolean;
  /** Just its icon, no button around it (the map's layers: 👁, 📌, fold; AGENTS.md's one exception). */
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <Tip text={label}>
      <Button
        {...props}
        className={plain ? "tool-button tool-plain" : "tool-button"}
        aria-label={label}
        {...(pressed !== undefined ? { "aria-pressed": pressed } : {})}
      >
        {children}
      </Button>
    </Tip>
  );
}

/** Closes a popup, a panel or a dialog: a grey ✕, only at its top right. Nothing is lost (never for removing). */
export function CloseButton({ label, ...props }: Omit<Base, "aria-label"> & { label?: string }) {
  const name = label ?? t.buttons.close;
  return (
    <Tip text={name}>
      <Button {...props} className="close-x" aria-label={name}>
        <X aria-hidden="true" size="1em" strokeWidth={2.4} />
      </Button>
    </Tip>
  );
}

/** Deletes for good: a danger button with a trash can and its words. It asks first, in a popover beside it:
 * `confirm` says what will be lost, then [🗑 Delete] [Cancel]. */
export function DeleteButton({
  children,
  confirm,
  onDelete,
  isDisabled,
}: {
  children: ReactNode;
  confirm: string;
  onDelete: () => void;
  isDisabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      <Button className="button button-danger" {...(isDisabled ? { isDisabled } : {})}>
        <Trash2 aria-hidden="true" size="1em" />
        {children}
      </Button>
      <Popover className="popover" placement="bottom end" offset={0}>
        <Dialog className="popover-body confirm-pop" role="alertdialog" aria-label={confirm}>
          <p>{confirm}</p>
          <div className="form-actions">
            <Button
              className="button button-danger"
              onPress={() => {
                setOpen(false);
                onDelete();
              }}
            >
              <Trash2 aria-hidden="true" size="1em" />
              {t.buttons.delete}
            </Button>
            <Button className="button" autoFocus onPress={() => setOpen(false)}>
              {t.buttons.cancel}
            </Button>
          </div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** ⋯: a row's less-used actions (Show in folder, Delete…), in words only. The menu hangs from the button like a
 * dropdown's list from its box: no gap, the button's bottom edge the line between them. */
export function MoreMenu({
  label,
  items,
  onAction,
  small = false,
}: {
  /** What it's for, for a screen reader ("More for Agent 0412"). */
  label: string;
  items: readonly (readonly [id: string, words: string])[];
  onAction: (id: string) => void;
  small?: boolean;
}) {
  return (
    <MenuTrigger>
      <Button className={small ? "button button-small more-button" : "button more-button"} aria-label={label}>
        ⋯
      </Button>
      <Popover className="popover menu-popover" placement="bottom end" offset={0}>
        <Menu className="menu" onAction={(k) => onAction(String(k))}>
          {items.map(([id, words]) => (
            <MenuItem key={id} id={id} className="choice-item" textValue={words}>
              {words}
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
