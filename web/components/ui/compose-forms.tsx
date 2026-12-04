// SPDX-License-Identifier: AGPL-3.0-only
//
// Compose forms: parts of the template and identity forms (styles/compose-forms.css).
//
//   <EditorFrame invalid={tooLong}><RichTextEditor … /></EditorFrame>
//     A field that holds a rich editor (a signature, a template body): the field's border, radius and
//     ground around the editor's toolbar and text; the focus ring while anything in it has focus; the
//     error colour when invalid (the editor itself carries aria-invalid).
import * as React from "react";
import { cn } from "@/lib/cn";

export interface EditorFrameProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The content failed validation: the error border. Tell assistive technology on the editor itself. */
  invalid?: boolean;
  /** The editor inside is read-only or disabled: the sunken ground. */
  disabled?: boolean;
}

/** A field-looking frame around a rich text editor. */
export const EditorFrame = React.forwardRef<HTMLDivElement, EditorFrameProps>(({ invalid, disabled, className, ...props }, ref) => (
  <div
    ref={ref}
    data-slot="editor-frame"
    data-invalid={invalid ? "" : undefined}
    data-disabled={disabled ? "" : undefined}
    className={cn("xs-compose-frame", className)}
    {...props}
  />
));
EditorFrame.displayName = "EditorFrame";
