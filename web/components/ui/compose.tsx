// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite compose parts: what only a message being written has. Look: styles/compose.css
// (.xs-compose-*), every value a theme token. The composer's buttons, fields, menus and toolbar are the
// library's own (Button, IconButton, Input, MenuPanel, the office Toolbar); these complete it.
//
//   ComposeInput        a text field drawn by the line or field around it (recipient input, subject):
//                       no box; inside a ComposeField no focus look of its own (the field shows it).
//   ComposeSelect       the From line's native select, bare (keeps the browser's own list and keys).
//   ComposeBody         the plain-text body: mono, no box; aria-invalid draws the error ring.
//   ComposeChip         a recipient chip (tone ok / warn / bad, editing, dragging); the composer owns
//                       its keys, drag and menu: every attribute passes through.
//   ComposeCaret        where a dragged chip will land.
//   ComposeSuggestions  the suggestion list under a recipient field (the library listbox, role
//                       listbox) and ComposeSuggestion, one option (role option, aria-selected).
//   ComposeAccount      the account a message goes out from: its colour dot (data) and name.
//   ComposeAttachment   an attachment tile (error state) and ComposeUpload, its upload tint + strip
//                       (role progressbar; a value draws the strip, none sweeps).
//   ComposeTextButton   a name that opens something (a tile's preview): text, underlined on hover.
//   ComposeDropOverlay  "Drop files to attach" over the message while files are dragged in.
import * as React from "react";
import { cn } from "@/lib/cn";

type DataSize = "sm" | "md" | "lg";

export interface ComposeInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  /** sm 20px (a chip being edited), md 28px (default), lg 32px (the subject line). */
  size?: DataSize;
}

/** A bare text field: its line or field draws the frame. */
export const ComposeInput = React.forwardRef<HTMLInputElement, ComposeInputProps>(function ComposeInput(
  { size, className, ...props },
  ref,
) {
  return <input ref={ref} data-slot="compose-input" data-size={size && size !== "md" ? size : undefined} className={cn("xs-compose-input", className)} {...props} />;
});

/** The From line's native select, bare. */
export const ComposeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function ComposeSelect(
  { className, ...props },
  ref,
) {
  return <select ref={ref} data-slot="compose-select" className={cn("xs-compose-select", className)} {...props} />;
});

/** The plain-text body. */
export const ComposeBody = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function ComposeBody(
  { className, ...props },
  ref,
) {
  return <textarea ref={ref} data-slot="compose-body" className={cn("xs-compose-body", className)} {...props} />;
});

export interface ComposeFieldProps extends React.HTMLAttributes<HTMLDivElement> {
  invalid?: boolean;
  /** A chip is dragged over the field. */
  dragOver?: boolean;
}

/** The recipient field: chips and the input after them, one field (data-recipient-field: its focus outline, app/accessibility.css). */
export const ComposeField = React.forwardRef<HTMLDivElement, ComposeFieldProps>(function ComposeField(
  { invalid, dragOver, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      data-recipient-field=""
      data-invalid={invalid ? "" : undefined}
      data-dragover={dragOver ? "" : undefined}
      className={cn("xs-compose-field", className)}
      {...props}
    />
  );
});

export interface ComposeChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: "ok" | "warn" | "bad";
  editing?: boolean;
  dragging?: boolean;
}

/** A recipient chip. */
export const ComposeChip = React.forwardRef<HTMLSpanElement, ComposeChipProps>(function ComposeChip(
  { tone, editing, dragging, className, ...props },
  ref,
) {
  return (
    <span
      ref={ref}
      data-tone={tone}
      data-editing={editing ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
      className={cn("xs-compose-chip", className)}
      {...props}
    />
  );
});

/** Where a dragged chip will land. */
export function ComposeCaret(props: React.HTMLAttributes<HTMLSpanElement>) {
  return <span aria-hidden="true" {...props} className={cn("xs-compose-caret", props.className)} />;
}

/** The listbox needs a name: the recipient field's label ("To") by id, or a label of its own. */
export type ComposeSuggestionsProps = Omit<React.HTMLAttributes<HTMLDivElement>, "aria-label" | "aria-labelledby"> & {
  /** Actions after the suggestions (search the directory): ComposeSuggestion `action` rows, buttons
   *  outside the listbox, so a list with no match is no empty listbox. */
  actions?: React.ReactNode;
} & ({ "aria-labelledby": string; "aria-label"?: undefined } | { "aria-label": string; "aria-labelledby"?: undefined });

/**
 * The suggestion panel under a recipient field (absolutely placed: the caller's layout classes say
 * where): the suggestions as a named listbox of options (`id` goes on the listbox, for the
 * combobox's aria-controls), drawn only while there are some, then the actions.
 */
export const ComposeSuggestions = React.forwardRef<HTMLDivElement, ComposeSuggestionsProps>(function ComposeSuggestions(
  { className, id, children, actions, "aria-label": label, "aria-labelledby": labelledBy, ...props },
  ref,
) {
  const hasOptions = React.Children.toArray(children).length > 0;
  return (
    <div ref={ref} data-animate="" className={cn("xs-listbox xs-compose-suggest", className)} {...props}>
      {hasOptions ? (
        <div role="listbox" id={id} aria-label={label} aria-labelledby={labelledBy}>
          {children}
        </div>
      ) : null}
      {actions}
    </div>
  );
});

export interface ComposeSuggestionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The option the keyboard is on (aria-selected and the highlight). */
  active?: boolean;
  /** A muted row (search the directory). */
  muted?: boolean;
  /** An action after the list (search the directory): a plain button, for ComposeSuggestions' `actions`. */
  action?: boolean;
}

/** One row of ComposeSuggestions. */
export const ComposeSuggestion = React.forwardRef<HTMLButtonElement, ComposeSuggestionProps>(function ComposeSuggestion(
  { active, muted, action, className, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      role={action ? undefined : "option"}
      aria-selected={action ? undefined : !!active}
      data-active={active ? "" : undefined}
      data-muted={muted ? "" : undefined}
      className={cn("xs-option", className)}
      {...props}
    />
  );
});

export interface ComposeAccountProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** The account's own colour (data). */
  colour?: string;
}

/** The account a message goes out from: a colour dot, then the children (its name). */
export function ComposeAccount({ colour, className, children, ...props }: ComposeAccountProps) {
  return (
    <span className={cn("xs-compose-account", className)} {...props}>
      <span aria-hidden="true" className="xs-compose-account-dot" style={colour ? ({ "--xs-compose-dot": colour } as React.CSSProperties) : undefined} />
      {children}
    </span>
  );
}

export interface ComposeAttachmentProps extends React.HTMLAttributes<HTMLDivElement> {
  error?: boolean;
}

/** An attachment tile. */
export function ComposeAttachment({ error, className, ...props }: ComposeAttachmentProps) {
  return <div data-error={error ? "" : undefined} className={cn("xs-compose-attach", className)} {...props} />;
}

export interface ComposeUploadProps {
  /** Its name (the file's). */
  label: string;
  /** 0-100; omitted: not known yet, a sweeping strip. */
  value?: number;
  /** How the value reads ("40 % uploaded"). */
  valueText?: string;
}

/** The upload of a tile: a tint over it and a strip along its foot. */
export function ComposeUpload({ label, value, valueText }: ComposeUploadProps) {
  const known = typeof value === "number";
  return (
    <div
      className="xs-compose-upload"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={known ? value : undefined}
      aria-valuetext={valueText}
      data-indeterminate={known ? undefined : ""}
    >
      <div className="xs-compose-upload-bar" style={known ? ({ "--xs-compose-progress": `${value}%` } as React.CSSProperties) : undefined} />
    </div>
  );
}

/** A name that opens something: text in the surrounding colour, underlined on hover. */
export const ComposeTextButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(function ComposeTextButton(
  { className, type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={cn("xs-compose-textbtn", className)} {...props} />;
});

/** Shown over the message while files are dragged in. */
export function ComposeDropOverlay({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="xs-compose-drop" data-slot="compose-drop">
      {icon}
      <span>{children}</span>
    </div>
  );
}
