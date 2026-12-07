// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, CloudUpload, File as FileIcon, X } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/cn";

export type FileRejectionReason = "type" | "size" | "count";

export interface FileRejection {
  file: File;
  reason: FileRejectionReason;
}

export interface FileDropProps {
  /** The files chosen so far (controlled). Without it the component keeps its own list. */
  files?: File[];
  defaultFiles?: File[];
  onFilesChange?: (files: File[]) => void;
  /** Called with the files that were turned away (wrong type, too large, one too many). */
  onReject?: (rejections: FileRejection[]) => void;
  /** As the input's accept: MIME types ("image/png", "image/*") and extensions (".pdf"), comma separated. */
  accept?: string;
  /**
   * `accept` only filters the file picker: a dropped file of another type still reaches
   * onFilesChange, for a screen that checks the content itself and says what is wrong in its own
   * words (an .ics import that reads the file). Size and count limits still apply.
   */
  filterOnly?: boolean;
  /** The largest file taken, in bytes. */
  maxSize?: number;
  /** More than one file. */
  multiple?: boolean;
  /** At most this many files in the list (with multiple). */
  maxFiles?: number;
  disabled?: boolean;
  /** The main line in the zone; "Drop files here" by default. */
  title?: React.ReactNode;
  /** The second line: what is taken, e.g. "PDF or JPG, up to 10 MB". */
  description?: React.ReactNode;
  /** Hide the chosen files list (the caller shows them elsewhere). */
  hideList?: boolean;
  className?: string;
  /** Put on the zone (a button), so a Field label names it. */
  id?: string;
  name?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
}

/** Whether a file matches an accept string (MIME types, type/* wildcards and .extensions). */
export function fileMatchesAccept(file: File, accept: string | undefined): boolean {
  if (!accept) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return accept
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith(".")) return name.endsWith(rule);
      if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
      return type === rule;
    });
}

/** A size in the user's language: "820 KB", "1.4 MB". */
export function formatFileSize(bytes: number, locale?: string): string {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;
  let n = bytes;
  let u = 0;
  while (n >= 1024 && u < units.length - 1) {
    n /= 1024;
    u++;
  }
  try {
    return new Intl.NumberFormat(locale, { style: "unit", unit: units[u], unitDisplay: "short", maximumFractionDigits: u >= 2 ? 1 : 0 }).format(n);
  } catch {
    return `${Math.round(n)} ${["B", "KB", "MB", "GB"][u]}`;
  }
}

/**
 * A place to drop files or choose them (styles/inputs.css .xs-filedrop): the zone is a button,
 * so Tab reaches it and Enter or Space opens the file picker; dragging files over it draws the
 * drop state. Files of the wrong type, too large or one too many are turned away with a message
 * that says which and why (announced); the chosen files are listed with their sizes and a
 * remove button each.
 */
export const FileDrop = React.forwardRef<HTMLButtonElement, FileDropProps>(
  (
    {
      files: filesProp,
      defaultFiles,
      onFilesChange,
      onReject,
      accept,
      filterOnly = false,
      maxSize,
      multiple = false,
      maxFiles,
      disabled = false,
      title,
      description,
      hideList = false,
      className,
      id,
      name,
      ...aria
    },
    ref,
  ) => {
    const t = useTranslations("xs_inputs");
    const inputRef = React.useRef<HTMLInputElement>(null);
    const [inner, setInner] = React.useState<File[]>(defaultFiles ?? []);
    const controlled = filesProp !== undefined;
    const files = controlled ? filesProp : inner;
    const [dragging, setDragging] = React.useState(false);
    const [errors, setErrors] = React.useState<string[]>([]);
    const dragDepth = React.useRef(0);
    const autoId = React.useId();
    const errorId = `${autoId}-errors`;

    const setFiles = (next: File[]) => {
      if (!controlled) setInner(next);
      onFilesChange?.(next);
    };

    const take = (incoming: File[]) => {
      if (disabled || incoming.length === 0) return;
      const rejected: FileRejection[] = [];
      const accepted: File[] = [];
      const limit = multiple ? (maxFiles ?? Infinity) : 1;
      const base = multiple ? files : [];
      for (const file of incoming) {
        if (!filterOnly && !fileMatchesAccept(file, accept)) rejected.push({ file, reason: "type" });
        else if (maxSize !== undefined && file.size > maxSize) rejected.push({ file, reason: "size" });
        else if (base.length + accepted.length >= limit) rejected.push({ file, reason: "count" });
        else accepted.push(file);
      }
      setErrors(
        rejected.map(({ file, reason }) =>
          reason === "type"
            ? t("file_wrong_type", { name: file.name })
            : reason === "size"
              ? t("file_too_large", { name: file.name, size: formatFileSize(file.size), max: formatFileSize(maxSize ?? 0) })
              : multiple
                ? t("file_too_many", { name: file.name, max: maxFiles ?? 1 })
                : t("file_only_one"),
        ),
      );
      if (rejected.length) onReject?.(rejected);
      if (accepted.length) setFiles([...base, ...accepted]);
    };

    const remove = (index: number) => {
      setFiles(files.filter((_, i) => i !== index));
      setErrors([]);
    };

    const describedBy = [aria["aria-describedby"], errors.length ? errorId : null].filter(Boolean).join(" ") || undefined;

    return (
      <div className={cn("xs-filedrop-field", className)} data-slot="file-drop">
        <button
          ref={ref}
          id={id}
          type="button"
          className="xs-filedrop"
          disabled={disabled}
          data-dragging={dragging ? "" : undefined}
          data-invalid={errors.length || aria["aria-invalid"] === true || aria["aria-invalid"] === "true" ? "" : undefined}
          data-disabled={disabled ? "" : undefined}
          aria-label={aria["aria-label"]}
          aria-labelledby={aria["aria-labelledby"]}
          aria-describedby={describedBy}
          aria-invalid={aria["aria-invalid"]}
          aria-required={aria["aria-required"]}
          onClick={() => inputRef.current?.click()}
          onDragEnter={(e) => {
            if (disabled || !Array.from(e.dataTransfer.types).includes("Files")) return;
            e.preventDefault();
            dragDepth.current++;
            setDragging(true);
          }}
          onDragOver={(e) => {
            if (disabled || !Array.from(e.dataTransfer.types).includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }}
          onDragLeave={() => {
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            dragDepth.current = 0;
            setDragging(false);
            take(Array.from(e.dataTransfer.files));
          }}
        >
          <CloudUpload className="xs-ic" aria-hidden="true" />
          <strong>{dragging ? t("drop_release") : title ?? t("drop_files")}</strong>
          <span className="xs-filedrop-hint">{description ?? t("or_choose")}</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          className="xs-sr"
          tabIndex={-1}
          aria-hidden="true"
          name={name}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(e) => {
            take(Array.from(e.target.files ?? []));
            // The same file can be chosen again after it was removed.
            e.target.value = "";
          }}
        />
        {errors.length > 0 ? (
          <ul id={errorId} className="xs-filedrop-errors" role="alert">
            {errors.map((msg, i) => (
              <li key={i} className="xs-error">
                <AlertCircle className="xs-ic" aria-hidden="true" />
                <span>{msg}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {!hideList && files.length > 0 ? (
          <ul className="xs-filelist" aria-label={t("chosen_files")}>
            {files.map((file, i) => (
              <li key={`${file.name}-${file.size}-${i}`}>
                <FileIcon className="xs-ic" aria-hidden="true" />
                <span dir="auto">{file.name}</span>
                <small>{formatFileSize(file.size)}</small>
                <IconButton label={t("remove_file", { name: file.name })} size="icon-sm" tone="danger" disabled={disabled} onClick={() => remove(i)}>
                  <X className="xs-ic" data-size="sm" aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  },
);
FileDrop.displayName = "FileDrop";

export interface FileDropTargetProps extends React.HTMLAttributes<HTMLElement> {
  /** "button": a choice the user clicks; "div": a region during a drag, which nothing can focus. */
  as?: "button" | "div";
  /** Files are dragged over it and it takes them. */
  dragging?: boolean;
  disabled?: boolean;
}

/**
 * The drop zone's look (.xs-filedrop) for a screen that runs its own drag (the app-wide drop
 * overlay's choices: attach, upload, import). Children: an icon (.xs-ic), a <strong> title and an
 * optional <span class="xs-filedrop-hint"> line.
 */
export const FileDropTarget = React.forwardRef<HTMLElement, FileDropTargetProps>(
  ({ as = "div", dragging, disabled, className, ...rest }, ref) => {
    const props = {
      className: cn("xs-filedrop", className),
      "data-dragging": dragging ? "" : undefined,
      "data-disabled": disabled ? "" : undefined,
      ...rest,
    };
    return as === "button"
      ? <button ref={ref as React.Ref<HTMLButtonElement>} type="button" aria-disabled={disabled || undefined} {...props} />
      : <div ref={ref as React.Ref<HTMLDivElement>} {...props} />;
  },
);
FileDropTarget.displayName = "FileDropTarget";
