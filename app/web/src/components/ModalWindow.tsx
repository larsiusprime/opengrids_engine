/** A dialog that blocks the screen (style guide: dialogs). Its title bar is brass across the whole top, with a red
 * square ✕ at its right that does what the dialog's Cancel or Close does. The window is never taller than the
 * screen: the title bar and the buttons at the foot stay in view, and only what's between them scrolls. */
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { t } from "../wording";

export function ModalWindow({
  title,
  isOpen = true,
  onClose,
  className,
  dismissable = true,
  alert = false,
  children,
}: {
  title: ReactNode;
  isOpen?: boolean;
  /** Cancel or Close: the ✕, Esc and (if dismissable) a click outside. */
  onClose: () => void;
  /** More on the window (its width): "settings-modal". */
  className?: string;
  /** A click outside closes it. Off where closing by accident would lose a choice part made. */
  dismissable?: boolean;
  /** It asks before something that can't be undone (Delete). */
  alert?: boolean;
  /** The sheets, the buttons last (.form-actions, .dlg-foot or a step's foot): they stay at the bottom. */
  children: ReactNode;
}) {
  return (
    <ModalOverlay
      className="modal-overlay"
      isDismissable={dismissable}
      isOpen={isOpen}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal className={className ? `modal ${className}` : "modal"}>
        <Dialog className="modal-dlg" {...(alert ? { role: "alertdialog" as const } : {})}>
          <div className="modal-bar">
            <Heading slot="title" className="modal-title">
              {title}
            </Heading>
            <Button className="modal-x" aria-label={t.buttons.close} onPress={onClose}>
              <X aria-hidden="true" size="1em" strokeWidth={3} />
            </Button>
          </div>
          <div className="modal-body">{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
