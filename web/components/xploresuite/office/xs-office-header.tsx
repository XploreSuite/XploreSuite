// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * The one document header under the XploreSuite bar, for Docs, Sheets and Slides: back to Files,
 * the file name (renamed in place), the save state, the editor's own controls (undo/redo, slide
 * show, draw, comments, panes, sidebar: from the editor's `chrome` event, run with handle.command),
 * share and download. The editor draws no title row of its own (ui.titleRow: false), so nothing
 * here is shown twice. Narrow windows move the secondary controls into a "More" menu.
 */

import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from "react";
import {
  AlertTriangle, ArrowLeft, Check, ChevronDown, CloudOff, Download, Layers, LayoutTemplate, ListTree, Loader2, Lock, MessageSquare,
  MoreHorizontal, Palette, PanelRight, PenTool, Play, Redo, RefreshCw, Search, Share2, SlidersHorizontal, Sparkles, StickyNote, Undo, X,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/cn";
import type { ChromeControl, ChromeState } from "./xs-office-frame-pool";
import { stemOf, type NameCheck } from "./xs-office";

export type SaveState =
  | { kind: "clean" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "saved"; at: Date }
  | { kind: "offline"; message: string }
  | { kind: "conflict"; message: string }
  | { kind: "error"; message: string };

/** Menus of the header open over the editor (z-56) and under dialogs (z-60). */
/** The name field and its sizing copy: the same font, padding and border, so they are the same width. */
const NAME_BOX = "min-w-[2ch] border border-transparent ps-1.5 pe-0.5 py-0.5 text-sm font-medium";
const MENU_Z = "z-[58]";

type IconType = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;

const ICON_OF_ID: Record<string, IconType> = {
  undo: Undo,
  redo: Redo,
  slideshow: Play,
  closeMaster: X,
  draw: PenTool,
  comments: MessageSquare,
  sidebar: PanelRight,
};
/** The editor's icon hint (a Material symbol name) or a pane id -> our icon. */
const ICON_OF_HINT: [RegExp, IconType][] = [
  [/undo/, Undo],
  [/redo/, Redo],
  [/play|slideshow|present/, Play],
  [/draw|pen|ink|edit/, PenTool],
  [/comment|chat|forum/, MessageSquare],
  [/sidebar|side_navigation|right_panel|dock/, PanelRight],
  [/outline|navigat|toc|list|tree/, ListTree],
  [/style|palette|theme|colou?r/, Palette],
  [/anim|motion|auto_awesome/, Sparkles],
  [/transition|layers|slides/, Layers],
  [/note|sticky/, StickyNote],
  [/layout|template|dashboard/, LayoutTemplate],
  [/find|search/, Search],
];

/** The icon for a control of the chrome state: ours by id, else by the editor's hint, else a neutral one. */
export function iconFor(control: Pick<ChromeControl, "id" | "icon">): IconType {
  const byId = ICON_OF_ID[control.id];
  if (byId) return byId;
  const hint = `${control.id} ${control.icon ?? ""}`.toLowerCase();
  for (const [re, icon] of ICON_OF_HINT) if (re.test(hint)) return icon;
  return SlidersHorizontal;
}

export interface XsOfficeHeaderProps {
  titleId: string;
  name: string;
  /** Tied to a file (opened, or made): rename, share and download need one. */
  bound: boolean;
  creating: boolean;
  readOnly: boolean;
  canRename: boolean;
  save: SaveState;
  /** The editor's controls (null: not loaded yet, or an editor that does not send them). */
  chrome: ChromeState | null;
  canCommand: boolean;
  onCommand(id: string): void;
  onBack(): void;
  /** Validate what the user typed (no request). */
  checkName(input: string): NameCheck;
  /** Rename to `name` (validated); rejects with the message to show. */
  onRename(name: string): Promise<void>;
  showRetry: boolean;
  onRetry(): void;
  showSave: boolean;
  onSave(): void;
  canShare: boolean;
  onShare(): void;
  canDownload: boolean;
  onDownload(): void;
}

export function XsOfficeHeader(props: XsOfficeHeaderProps) {
  const { chrome, canCommand, onCommand } = props;
  const primary = canCommand ? chrome?.primary ?? [] : [];
  const secondary = canCommand ? chrome?.secondary ?? [] : [];
  const hasOverflow = secondary.length > 0 || props.canShare || props.canDownload;
  return (
    <header
      data-testid="xs-office-header"
      data-chrome={chrome ? chrome.kind : "none"}
      className={cn(
        "flex shrink-0 items-center gap-1 border-b border-(--xs-c-border) bg-(--xs-c-surface) px-2 text-(--xs-c-text)",
        "min-h-[calc(var(--xs-ui-btn-h,36px)+12px)]",
      )}
    >
      <Button variant="ghost" size="sm" onClick={props.onBack} aria-label="Back to Files" data-testid="xs-office-back" className="shrink-0">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        <span className="hidden md:inline">Files</span>
      </Button>
      <span className="mx-1 h-5 w-px shrink-0 bg-(--xs-c-border)" aria-hidden="true" />
      <NameField
        titleId={props.titleId}
        name={props.name}
        editable={props.bound && props.canRename && !props.readOnly}
        checkName={props.checkName}
        onRename={props.onRename}
      />
      {props.readOnly && (
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-(--xs-c-surface2) px-2 py-0.5 text-xs text-(--xs-c-muted)"
          data-testid="xs-office-readonly"
        >
          <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
        </span>
      )}

      {primary.length > 0 && (
        <div role="toolbar" aria-label="Edit" className="ms-1 flex shrink-0 items-center gap-0.5" data-testid="xs-office-chrome-primary">
          <span className="mx-1 hidden h-5 w-px bg-(--xs-c-border) sm:block" aria-hidden="true" />
          {primary.map((c) => <ChromeButton key={c.id} control={c} onCommand={onCommand} />)}
        </div>
      )}

      <div className="ms-auto flex min-w-0 items-center gap-1">
        <SaveStatus save={props.save} readOnly={props.readOnly} creating={props.creating} />
        {props.showRetry && (
          <Button variant="outline" size="sm" onClick={props.onRetry} data-testid="xs-office-retry">
            <RefreshCw aria-hidden="true" className="h-4 w-4" /> Retry
          </Button>
        )}
        {props.showSave && (
          <Button variant="primary" size="sm" onClick={props.onSave} data-testid="xs-office-save">Save</Button>
        )}
        {secondary.length > 0 && (
          <div role="toolbar" aria-label="View" className="hidden items-center gap-0.5 lg:flex" data-testid="xs-office-chrome-secondary">
            <span className="mx-1 h-5 w-px bg-(--xs-c-border)" aria-hidden="true" />
            {secondary.map((c) => <ChromeButton key={c.id} control={c} onCommand={onCommand} />)}
          </div>
        )}
        {(props.canShare || props.canDownload) && (
          <div className="hidden items-center gap-0.5 sm:flex">
            <span className="mx-1 h-5 w-px bg-(--xs-c-border)" aria-hidden="true" />
            {props.canShare && (
              <IconButton label="Share" onClick={props.onShare} data-testid="xs-office-share">
                <Share2 className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            )}
            {props.canDownload && (
              <IconButton label="Download" onClick={props.onDownload} data-testid="xs-office-download">
                <Download className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            )}
          </div>
        )}
        {hasOverflow && (
          <OverflowMenu
            secondary={secondary}
            onCommand={onCommand}
            canShare={props.canShare}
            onShare={props.onShare}
            canDownload={props.canDownload}
            onDownload={props.onDownload}
          />
        )}
      </div>
    </header>
  );
}

/** One control of the editor: a button, a toggle (aria-pressed) or a split button with its menu. */
function ChromeButton({ control, onCommand }: { control: ChromeControl; onCommand(id: string): void }) {
  const Icon = iconFor(control);
  const testId = `xs-office-cmd-${control.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  if (control.menu && control.menu.length > 0) {
    return (
      <div className="xs-split inline-flex items-center" data-testid={testId}>
        <Button
          variant="ghost"
          size="sm"
          disabled={!control.enabled}
          onClick={() => onCommand(control.id)}
          title={control.label}
          aria-pressed={control.on === undefined ? undefined : control.on}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span className="hidden xl:inline">{control.label}</span>
          <span className="sr-only xl:hidden">{control.label}</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" data-part="arrow" aria-label={`${control.label}: more`} title={`${control.label}: more`} disabled={!control.enabled} className="px-1">
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={MENU_Z}>
            {control.menu.map((m) => (
              <DropdownMenuItem key={m.id} disabled={!m.enabled} onSelect={() => onCommand(m.id)} data-testid={`xs-office-cmd-${m.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`}>
                {m.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }
  return (
    <IconButton
      label={control.label}
      disabled={!control.enabled}
      pressed={control.on}
      onClick={() => onCommand(control.id)}
      data-testid={testId}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </IconButton>
  );
}

function OverflowMenu({ secondary, onCommand, canShare, onShare, canDownload, onDownload }: {
  secondary: ChromeControl[];
  onCommand(id: string): void;
  canShare: boolean;
  onShare(): void;
  canDownload: boolean;
  onDownload(): void;
}) {
  // Shown only where something it holds is hidden: below lg for the view controls, below sm for share/download.
  const onlySmall = secondary.length === 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label="More" className={onlySmall ? "sm:hidden" : "lg:hidden"} data-testid="xs-office-more">
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={MENU_Z}>
        {secondary.map((c) => {
          const Icon = iconFor(c);
          if (c.on !== undefined) {
            return (
              <DropdownMenuCheckboxItem key={c.id} checked={c.on} disabled={!c.enabled} onSelect={() => onCommand(c.id)}>
                {c.label}
              </DropdownMenuCheckboxItem>
            );
          }
          return (
            <DropdownMenuItem key={c.id} disabled={!c.enabled} onSelect={() => onCommand(c.id)}>
              <Icon className="h-4 w-4" aria-hidden="true" /> {c.label}
            </DropdownMenuItem>
          );
        })}
        {secondary.length > 0 && (canShare || canDownload) && <DropdownMenuSeparator className="sm:hidden" />}
        {canShare && (
          <DropdownMenuItem className="sm:hidden" onSelect={onShare}>
            <Share2 className="h-4 w-4" aria-hidden="true" /> Share
          </DropdownMenuItem>
        )}
        {canDownload && (
          <DropdownMenuItem className="sm:hidden" onSelect={onDownload}>
            <Download className="h-4 w-4" aria-hidden="true" /> Download
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The file name, renamed in place: the stem is edited, the extension stays. Enter or leaving the
 * field renames, Escape puts the name back. A name that cannot be used is said under the field and
 * the field stays open.
 */
function NameField({ titleId, name, editable, checkName, onRename }: {
  titleId: string;
  name: string;
  editable: boolean;
  checkName(input: string): NameCheck;
  onRename(name: string): Promise<void>;
}) {
  const ext = name.lastIndexOf(".") > 0 ? name.slice(name.lastIndexOf(".")) : "";
  const [draft, setDraft] = useState(stemOf(name));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusedRef = useRef(false);
  const cancelledRef = useRef(false);
  const errorId = useId();

  // The name changed elsewhere (the editor's File > Rename, a save as): follow it unless the user is typing.
  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(stemOf(name));
      setError(null);
    }
  }, [name]);

  const commit = async () => {
    if (busy) return;
    const typed = draft;
    if (typed.trim() === stemOf(name)) {
      setDraft(stemOf(name));
      setError(null);
      return;
    }
    const check = checkName(typed);
    if (!check.ok) {
      setError(check.message);
      inputRef.current?.focus();
      return;
    }
    if (check.name === name) {
      setDraft(stemOf(name));
      setError(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onRename(check.name);
      setDraft(stemOf(check.name));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  if (!editable) {
    return (
      <h2 id={titleId} className="min-w-0 truncate px-1 text-sm font-medium" title={name} data-testid="xs-office-name">
        {name || "Document"}
      </h2>
    );
  }
  return (
    <div className="relative flex min-w-0 max-w-[min(28rem,45vw)] items-center">
      <h2 id={titleId} className="sr-only">{name}</h2>
      {/* The field is as wide as its text (an invisible copy of the text sizes the grid cell both share,
          capped by the row's max width), so the extension sits right after the name, at rest and while editing. */}
      <span className="inline-grid min-w-0 items-center" data-testid="xs-office-name-box">
        <span
          aria-hidden="true"
          className={cn(NAME_BOX, "invisible col-start-1 row-start-1 overflow-hidden whitespace-pre")}
          data-testid="xs-office-name-mirror"
        >
          {draft || " "}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={draft}
          aria-label="File name"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          title={name}
          disabled={busy}
          data-testid="xs-office-name-input"
          size={1}
          onChange={(e) => { setDraft(e.target.value); if (error) setError(null); }}
          onFocus={(e) => { focusedRef.current = true; cancelledRef.current = false; e.currentTarget.select(); }}
          onBlur={() => {
            focusedRef.current = false;
            if (cancelledRef.current) { cancelledRef.current = false; return; }
            void commit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // Leaving the field renames (onBlur); a refused name brings the focus back.
              e.preventDefault();
              inputRef.current?.blur();
            } else if (e.key === "Escape") {
              e.preventDefault();
              cancelledRef.current = true;
              setDraft(stemOf(name));
              setError(null);
              inputRef.current?.blur();
            }
          }}
          className={cn(
            NAME_BOX,
            "col-start-1 row-start-1 w-full min-w-0 truncate rounded-(--xs-r-control) bg-transparent text-(--xs-c-text)",
            "hover:border-(--xs-c-border) focus:border-(--xs-c-focus) focus:bg-(--xs-c-input-bg) focus:outline-none focus-visible:outline-2 focus-visible:outline-(--xs-c-focus)",
            error && "border-(--xs-c-bad-fg)",
          )}
        />
      </span>
      <span className="shrink-0 text-sm text-(--xs-c-muted)" aria-hidden="true" data-testid="xs-office-name-ext">{ext}</span>
      {busy && <Loader2 className="ms-1 h-3.5 w-3.5 shrink-0 animate-spin text-(--xs-c-muted)" aria-hidden="true" />}
      {error && (
        <p
          id={errorId}
          role="alert"
          data-testid="xs-office-name-error"
          className={cn("absolute start-0 top-full mt-1 w-max max-w-xs rounded-(--xs-r-control) bg-(--xs-c-bad-bg) px-2 py-1 text-xs text-(--xs-c-bad-fg) shadow", MENU_Z)}
        >
          {error}
        </p>
      )}
    </div>
  );
}

function SaveStatus({ save, readOnly, creating }: { save: SaveState; readOnly: boolean; creating: boolean }) {
  let state: string = save.kind;
  let icon: ReactNode = null;
  let label = "";
  let detail = "";
  if (creating) {
    state = "creating";
    icon = <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />;
    label = "Creating…";
  } else if (readOnly) {
    state = "readonly";
    label = "Read-only";
  } else {
    switch (save.kind) {
      case "clean":
        label = "Saved";
        icon = <Check className="h-3.5 w-3.5" aria-hidden="true" />;
        break;
      case "saved":
        label = "Saved";
        detail = `Saved at ${save.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
        icon = <Check className="h-3.5 w-3.5" aria-hidden="true" />;
        break;
      case "dirty":
        label = "Unsaved";
        detail = "Unsaved changes";
        break;
      case "saving":
        label = "Saving…";
        icon = <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />;
        break;
      case "offline":
        label = "Offline";
        detail = save.message;
        icon = <CloudOff className="h-3.5 w-3.5 text-(--xs-c-warn-fg)" aria-hidden="true" />;
        break;
      case "conflict":
        label = "Conflict";
        detail = save.message;
        icon = <AlertTriangle className="h-3.5 w-3.5 text-(--xs-c-bad-fg)" aria-hidden="true" />;
        break;
      case "error":
        label = "Not saved";
        detail = save.message;
        icon = <AlertTriangle className="h-3.5 w-3.5 text-(--xs-c-bad-fg)" aria-hidden="true" />;
        break;
    }
  }
  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="xs-office-status"
      data-state={state}
      title={detail || label}
      className="inline-flex min-w-0 shrink items-center gap-1.5 truncate px-1 text-xs text-(--xs-c-muted)"
    >
      {icon}
      <span className="truncate">{label}</span>
      {detail && detail !== label && <span className="sr-only">: {detail}</span>}
    </span>
  );
}
