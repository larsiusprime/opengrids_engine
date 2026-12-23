/** A guided wizard's frame (SPEC D14), as OAK box's Data tab: the steps on the left, one question at a time on the
 * right, Back and Next at the bottom right. Trimmed from OAK box's Steps.tsx: no rail toggle, no parts. */
import type { ReactNode } from "react";
import { Button } from "react-aria-components";
import warningIcon from "../assets/noto/emoji_u26a0.svg";
import blockingIcon from "../assets/noto/emoji_u274c.svg";
import doneIcon from "../assets/noto/emoji_u2705.svg";
import { t } from "../wording";

/** A step's mark: ✅ done, ⚠ to look at, ❌ blocks it; blank shows only its number. */
export type StepStatus = "done" | "attention" | "blocked" | "blank";
export type Step = { key: string; title: string; status: StepStatus; disabled?: boolean };

const ICONS: Record<StepStatus, string | null> = {
  done: doneIcon,
  attention: warningIcon,
  blocked: blockingIcon,
  blank: null,
};

/** How an overview is marked in a step list: an introduction, never done or to look at. */
export const OVERVIEW_MARK = "◆";

/** The frame: `steps` listed in order (an overview first, if its key is "overview"), `current` open. */
export function StepFrame({
  steps,
  current,
  go,
  label,
  children,
}: {
  steps: Step[];
  current: string;
  go: (key: string) => void;
  /** What the list is, for a screen reader ("Data steps"). */
  label: string;
  children: ReactNode;
}) {
  const numbered = steps.filter((s) => s.key !== "overview");
  return (
    <div className="wiz">
      <ol className="wiz-steps" aria-label={label}>
        {steps.map((s) => {
          const overview = s.key === "overview";
          const icon = overview ? null : ICONS[s.status];
          return (
            <li key={s.key} className={["wiz-step", s.key === current ? "now" : "", s.status].join(" ")}>
              <button
                type="button"
                disabled={s.disabled}
                onClick={() => go(s.key)}
                aria-current={s.key === current ? "step" : undefined}
                title={s.title}
              >
                <span className="n" aria-hidden="true">
                  {overview ? OVERVIEW_MARK : numbered.indexOf(s) + 1}
                </span>
                <span className="mark" aria-hidden="true">
                  {icon && <img src={icon} alt="" className="wiz-step-icon" />}
                </span>
                <span className="t">{s.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="wiz-main">{children}</div>
    </div>
  );
}

/** A step's page: its question, a line on why, and what's to do. */
export function StepPage({
  title,
  lede,
  children,
}: {
  /** None where the window's title already says it (Comp rules). */
  title?: string;
  lede?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="wiz-body">
      {title && <h2 className="wiz-q">{title}</h2>}
      {lede && <p className="wiz-lede">{lede}</p>}
      {children}
    </div>
  );
}

export type Action = { label: string; onPress: () => void; disabled?: boolean; primary?: boolean };

/** The bar under a step: a note on what's left on the left; Back, any other actions, then Next on the right. */
export function StepFoot({
  back,
  backLabel,
  next,
  extra = [],
  note,
  left,
}: {
  back?: (() => void) | null;
  /** Back's words, if not Back (Close, in a dialog's first step). */
  backLabel?: string | undefined;
  next?: Action | null;
  extra?: Action[];
  note?: ReactNode;
  /** A button of the page's own at the left (Back to the defaults). */
  left?: ReactNode;
}) {
  // Nothing to put in it (an item unfolded in Setup's list, with no buttons of its own): no bar at all.
  if (!left && !note && !back && !next && !extra.length) return null;
  return (
    <div className="wiz-foot">
      {left}
      {note && <span className="wiz-foot-note">{note}</span>}
      <span className="wiz-grow" />
      {back && (
        <Button className="button" onPress={back} data-nav="back">
          {backLabel ?? t.wizard.back}
        </Button>
      )}
      {extra.map((a) => (
        <Button
          key={a.label}
          className={a.primary ? "button button-primary" : "button"}
          isDisabled={!!a.disabled}
          onPress={a.onPress}
        >
          {a.label}
        </Button>
      ))}
      {next && (
        <Button
          className="button button-primary"
          isDisabled={!!next.disabled}
          onPress={next.onPress}
          data-nav="next"
        >
          {next.label}
        </Button>
      )}
    </div>
  );
}
