// SPDX-License-Identifier: AGPL-3.0-only
//
// A task list's parts (styles/tasks.css): the row of a task, its round done tick, the button that opens
// it, its title, and the quick-add field at the top of the list. The row holds two controls (the tick
// and the open button), so it is a plain container with the list row's look (.xs-row's hover, selection
// fill and row line), not a ListRow, which is itself the one control of its row.
//
//   <TaskQuickInput placeholder="Add a task" aria-label="Add a task" value={…} onChange={…} />
//   <TaskRow selected={open} onClick={…}>
//     <TaskCheck done={done} label={done ? "Mark incomplete" : "Mark complete"} onClick={…} />
//     <TaskRowMain onClick={…}><TaskTitle done={done}>File the GST return</TaskTitle> …meta…</TaskRowMain>
//   </TaskRow>
import * as React from "react";
import { Check } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface TaskRowProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The open task: the selection fill (and the selection mark where the theme has one). */
  selected?: boolean;
}

/** One task of a list: the list row's look around the tick and the open button. The screen lays out the inside. */
const TaskRow = React.forwardRef<HTMLDivElement, TaskRowProps>(({ selected, className, ...props }, ref) => (
  <div ref={ref} data-slot="task-row" data-selected={selected ? "" : undefined} className={cn("xs-task-row", className)} {...props} />
));
TaskRow.displayName = "TaskRow";

export interface TaskCheckProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  done: boolean;
  /** What a press does ("Mark complete" / "Mark incomplete"): the button's name. */
  label: string;
}

/** The round tick before a task: empty, or filled in the success colour with a check when done. */
const TaskCheck = React.forwardRef<HTMLButtonElement, TaskCheckProps>(({ done, label, type = "button", className, ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    aria-label={label}
    data-slot="task-check"
    data-done={done ? "" : undefined}
    className={cn("xs-task-check", className)}
    {...props}
  >
    {done ? <Check aria-hidden="true" /> : null}
  </button>
));
TaskCheck.displayName = "TaskCheck";

/** The rest of the row as one button: Tab reaches the task and Enter opens it. */
const TaskRowMain = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(({ type = "button", className, ...props }, ref) => (
  <button ref={ref} type={type} data-slot="task-row-main" className={cn("xs-task-main", className)} {...props} />
));
TaskRowMain.displayName = "TaskRowMain";

/** A task's title: medium weight, cut with an ellipsis; done, struck through and muted. */
const TaskTitle = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement> & { done?: boolean }>(({ done, className, ...props }, ref) => (
  <span ref={ref} data-slot="task-title" data-done={done ? "" : undefined} className={cn("xs-task-title", className)} {...props} />
));
TaskTitle.displayName = "TaskTitle";

/** The quick-add field at the top of a task list: a bare line of text (the list's row line is its edge). */
const TaskQuickInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ type = "text", className, ...props }, ref) => (
  <input ref={ref} type={type} data-slot="task-quick-input" className={cn("xs-task-quick", className)} {...props} />
));
TaskQuickInput.displayName = "TaskQuickInput";

export { TaskRow, TaskCheck, TaskRowMain, TaskTitle, TaskQuickInput };
