// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface TreeNode {
  id: string;
  label: string;
  /** A leading icon (decorative), e.g. a folder glyph with className "xs-ic". */
  icon?: React.ReactNode;
  /** A trailing number (unread or item count); 0 and undefined show nothing. */
  count?: number;
  /** Bold count (unread mail) rather than a muted total. */
  countStrong?: boolean;
  /** Read after the count: "unread", "items". */
  countLabel?: string;
  disabled?: boolean;
  children?: TreeNode[];
}

export interface TreeProps extends Omit<React.HTMLAttributes<HTMLUListElement>, "onSelect"> {
  items: TreeNode[];
  /** The tree's accessible name ("Folders"). */
  label: string;
  selectedId?: string | null;
  onSelect?: (id: string, node: TreeNode) => void;
  /** Controlled expanded ids; without it the tree keeps its own (start with `defaultExpanded`). */
  expanded?: string[];
  defaultExpanded?: string[];
  onExpandedChange?: (ids: string[]) => void;
  /** Moving with the keys (arrows, Home/End, a letter) also selects, as in a folder picker. */
  selectionFollowsFocus?: boolean;
  /** Enter or a double click on an item that can be chosen: "pick this one" (a picker's OK). */
  onActivate?: (id: string, node: TreeNode) => void;
}

interface Flat {
  node: TreeNode;
  level: number;
  parent: string | null;
  /** Place among its siblings (aria-posinset / aria-setsize). */
  pos: number;
  size: number;
}

/**
 * A folder tree (role="tree"): expand and collapse, counts, the selected item on the selection tint.
 * One Tab stop; Up/Down move, Right opens or goes to the first child, Left closes or goes to the parent,
 * Home/End, Enter/Space select, * opens all siblings, and typing a letter jumps to the next item starting with it.
 */
function Tree({ items, label, selectedId, onSelect, expanded: expandedProp, defaultExpanded, onExpandedChange, selectionFollowsFocus, onActivate, className, ...props }: TreeProps) {
  const [expState, setExpState] = React.useState<string[]>(defaultExpanded ?? []);
  const expanded = React.useMemo(() => new Set(expandedProp ?? expState), [expandedProp, expState]);
  const [focusId, setFocusId] = React.useState<string | null>(null);
  const refs = React.useRef(new Map<string, HTMLLIElement>());
  // A treeitem contains its children: name each by its own row, not by everything under it.
  const uid = React.useId();
  const rowId = (id: string) => `${uid}-${id}`;

  const visible = React.useMemo(() => {
    const out: Flat[] = [];
    const walk = (nodes: TreeNode[], level: number, parent: string | null) => {
      nodes.forEach((n, i) => {
        out.push({ node: n, level, parent, pos: i + 1, size: nodes.length });
        if (n.children?.length && expanded.has(n.id)) walk(n.children, level + 1, n.id);
      });
    };
    walk(items, 1, null);
    return out;
  }, [items, expanded]);

  const tabStop =
    (focusId && visible.some((v) => v.node.id === focusId) ? focusId : null) ??
    (selectedId && visible.some((v) => v.node.id === selectedId) ? selectedId : null) ??
    visible[0]?.node.id;

  const setExpanded = (next: Set<string>) => {
    const ids = Array.from(next);
    if (expandedProp === undefined) setExpState(ids);
    onExpandedChange?.(ids);
  };
  const toggle = (id: string, open?: boolean) => {
    const next = new Set(expanded);
    const want = open ?? !next.has(id);
    if (want) next.add(id);
    else next.delete(id);
    setExpanded(next);
  };
  const focus = (id: string | undefined) => {
    if (!id) return;
    setFocusId(id);
    refs.current.get(id)?.focus();
  };
  const select = (n: TreeNode) => {
    if (n.disabled) return;
    onSelect?.(n.id, n);
  };
  // A move with the keys: focus, and with selectionFollowsFocus select too.
  const move = (id: string | undefined) => {
    focus(id);
    const v = id ? visible.find((x) => x.node.id === id) : undefined;
    if (selectionFollowsFocus && v) select(v.node);
  };
  const activate = (n: TreeNode) => {
    if (n.disabled || !onActivate) return false;
    onActivate(n.id, n);
    return true;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const at = visible.findIndex((v) => v.node.id === (focusId ?? tabStop));
    if (at < 0) return;
    const cur = visible[at];
    const hasKids = !!cur.node.children?.length;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const key = rtl && e.key === "ArrowRight" ? "ArrowLeft" : rtl && e.key === "ArrowLeft" ? "ArrowRight" : e.key;
    let handled = true;
    switch (key) {
      case "ArrowDown":
        move(visible[at + 1]?.node.id);
        break;
      case "ArrowUp":
        move(visible[at - 1]?.node.id);
        break;
      case "Home":
        move(visible[0]?.node.id);
        break;
      case "End":
        move(visible[visible.length - 1]?.node.id);
        break;
      case "ArrowRight":
        if (hasKids && !expanded.has(cur.node.id)) toggle(cur.node.id, true);
        else if (hasKids) move(cur.node.children![0].id);
        break;
      case "ArrowLeft":
        if (hasKids && expanded.has(cur.node.id)) toggle(cur.node.id, false);
        else if (cur.parent) move(cur.parent);
        break;
      case "Enter":
        select(cur.node);
        activate(cur.node);
        break;
      case " ":
        select(cur.node);
        break;
      case "*": {
        const next = new Set(expanded);
        for (const v of visible) if (v.parent === cur.parent && v.node.children?.length) next.add(v.node.id);
        setExpanded(next);
        break;
      }
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const ch = e.key.toLocaleLowerCase();
          const order = [...visible.slice(at + 1), ...visible.slice(0, at + 1)];
          move(order.find((v) => v.node.label.toLocaleLowerCase().startsWith(ch))?.node.id);
        } else handled = false;
    }
    if (handled) e.preventDefault();
  };

  // The items are drawn flat, one row each, in the order they show; aria-level, -setsize and -posinset
  // carry the hierarchy (the ARIA tree pattern allows treeitems owned directly by the tree). Nested
  // groups would put every child's text inside its parent item, so an open folder's visible text would
  // no longer match its name (WCAG 2.5.3) and a screen reader reading the item would read its children.
  const rows = visible.map(({ node: n, level, pos, size }) => {
    const hasKids = !!n.children?.length;
    const open = hasKids && expanded.has(n.id);
    return (
      <li
        key={n.id}
        ref={(el) => {
          if (el) refs.current.set(n.id, el);
          else refs.current.delete(n.id);
        }}
        role="treeitem"
        aria-labelledby={rowId(n.id)}
        aria-level={level}
        aria-setsize={size}
        aria-posinset={pos}
        aria-expanded={hasKids ? open : undefined}
        aria-selected={selectedId === n.id}
        aria-disabled={n.disabled || undefined}
        tabIndex={n.id === tabStop ? 0 : -1}
        className="xs-tree-item"
        onFocus={(e) => {
          if (e.target === e.currentTarget) setFocusId(n.id);
        }}
        // On the item (its one row is all it holds): a click anywhere on it, the item itself included.
        onClick={() => {
          focus(n.id);
          select(n);
        }}
        onDoubleClick={() => activate(n)}
      >
        <div
          id={rowId(n.id)}
          className="xs-tree-row"
          style={{ ["--xs-tree-level" as string]: level }}
        >
          <span
            className="xs-tree-twisty"
            aria-hidden="true"
            onClick={(e) => {
              if (!hasKids) return;
              e.stopPropagation();
              focus(n.id);
              toggle(n.id);
            }}
          >
            {hasKids ? <ChevronRight className="xs-ic" /> : null}
          </span>
          {n.icon}
          <span className="xs-tree-label">{n.label}</span>
          {/* a word break, so label and count read as two words ("Suppliers 3"), seen and spoken */}
          {n.count ? " " : null}
          {n.count ? (
            <span className="xs-tree-count" data-strong={n.countStrong ? "" : undefined}>
              {n.count}
              {n.countLabel ? (
                <>
                  {" "}
                  <span className="xs-sr">{n.countLabel}</span>
                </>
              ) : null}
            </span>
          ) : null}
        </div>
      </li>
    );
  });

  return (
    <ul role="tree" aria-label={label} data-slot="tree" className={cn("xs-tree", className)} onKeyDown={onKeyDown} {...props}>
      {rows}
    </ul>
  );
}

export { Tree };
