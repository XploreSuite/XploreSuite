// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite Stepper: the steps of a setup wizard (Business details > GST > Mailboxes > Invite team).
// An ordered list; each step shows its number, a check when complete or an alert when it has an
// error; the current step has aria-current="step". Steps already done can be revisited when
// onStepSelect is given (they become buttons). Horizontal (a wizard header; on a narrow container
// only the current step keeps its title) or vertical (a side list with descriptions).
// Look: styles/navigation.css .xs-stepper (marker shape per theme: --xs-ui-step-r).
//
//   <Stepper current={1} steps={[
//     { title: "Business details" }, { title: "GST", description: "29ABCDE1234F1Z5" },
//     { title: "Mailboxes", state: "error", description: "2 addresses are taken" }, { title: "Invite team" },
//   ]} onStepSelect={setStep} />
import * as React from "react";
import { AlertCircle, Check } from "@/components/icons";
import { cn } from "@/lib/cn";

export type StepState = "complete" | "current" | "upcoming" | "error";

export interface StepItem {
  title: string;
  description?: React.ReactNode;
  /** Overrides the state worked out from `current` (an error on any step; a skipped step stays upcoming). */
  state?: StepState;
  /** Not selectable even when onStepSelect is given. */
  disabled?: boolean;
}

export interface StepperProps extends Omit<React.OlHTMLAttributes<HTMLOListElement>, "children"> {
  steps: ReadonlyArray<StepItem>;
  /** Index of the current step (from 0). Steps before it are complete. */
  current: number;
  orientation?: "horizontal" | "vertical";
  size?: "sm" | "md";
  /** Go back to a step: complete and error steps become buttons. */
  onStepSelect?: (index: number) => void;
  /** For screen readers after each title: "completed", "current step", "has an error". */
  stateLabels?: Partial<Record<StepState, string>>;
  "aria-label"?: string;
}

const STATE_LABELS_EN: Record<StepState, string> = {
  complete: "completed",
  current: "current step",
  upcoming: "not started",
  error: "needs attention",
};

export function stepState(index: number, current: number, override?: StepState): StepState {
  if (override) return override;
  if (index < current) return "complete";
  if (index === current) return "current";
  return "upcoming";
}

/** The steps of a wizard. See the file header. */
export const Stepper = React.forwardRef<HTMLOListElement, StepperProps>(
  ({ steps, current, orientation = "horizontal", size = "md", onStepSelect, stateLabels, className, "aria-label": ariaLabel = "Progress", ...rest }, ref) => {
    const labels = { ...STATE_LABELS_EN, ...stateLabels };
    return (
      <ol
        ref={ref}
        aria-label={ariaLabel}
        data-slot="stepper"
        data-orientation={orientation}
        data-size={size}
        className={cn("xs-stepper", className)}
        {...rest}
      >
        {steps.map((step, i) => {
          const state = stepState(i, current, step.state);
          const isCurrent = i === current;
          const selectable = !!onStepSelect && !step.disabled && !isCurrent && (state === "complete" || state === "error");
          const marker =
            state === "complete" ? (
              <Check className="xs-ic" aria-hidden="true" />
            ) : state === "error" ? (
              <AlertCircle className="xs-ic" aria-hidden="true" />
            ) : (
              <span aria-hidden="true">{i + 1}</span>
            );
          const content = (
            <>
              <span className="xs-step-ind">{marker}</span>
              <span className="xs-step-text">
                <span className="xs-step-title">
                  {step.title}
                  <span className="xs-sr">, {labels[state]}</span>
                </span>
                {step.description ? <span className="xs-step-desc">{step.description}</span> : null}
              </span>
            </>
          );
          return (
            <li key={i} className="xs-step" data-state={state} aria-current={isCurrent ? "step" : undefined}>
              {selectable ? (
                <button type="button" className="xs-step-main" onClick={() => onStepSelect!(i)}>
                  {content}
                </button>
              ) : (
                <span className="xs-step-main">{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    );
  },
);
Stepper.displayName = "Stepper";
