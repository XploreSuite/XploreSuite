// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Gallery sections: list toolbars (the list's own toolbar row, ListBar strips, GroupToggle headers).

import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CheckSquare,
  FolderInput,
  Mail,
  MailOpen,
  MoreVertical,
  RefreshCw,
  Square,
  Tag,
  Trash2,
} from "@/components/icons";
import { Button } from "../../button";
import { Chip } from "../../chip";
import { GroupToggle } from "../../group-toggle";
import { IconButton } from "../../icon-button";
import { ListBar } from "../../list-bar";
import { Separator } from "../../separator";
import { Spinner } from "../../spinner";
import { Text } from "../../text";
import { ToolbarButton } from "../../toolbar";
import { Pane, Specimen, Specimens } from "../demo";
import type { CSSProperties } from "react";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function Divider() {
  return (
    <div style={{ display: "flex", height: 24, marginInline: 4 }}>
      <Separator orientation="vertical" />
    </div>
  );
}

function ListToolbarDemo() {
  return (
    <Specimens>
      <Specimen label="Nothing selected: select all, refresh, more, range" wide>
        <Pane ground="surface">
          <div style={{ display: "flex", alignItems: "center", gap: 4, height: 48, paddingInline: 5 }}>
            <ToolbarButton size="icon-lg" role="checkbox" aria-checked={false} label="Select">
              <Square {...ic} />
            </ToolbarButton>
            <ToolbarButton size="icon-lg" label="Refresh">
              <RefreshCw {...ic} />
            </ToolbarButton>
            <ToolbarButton size="icon-lg" label="More actions" aria-haspopup="menu" aria-expanded={false}>
              <MoreVertical {...ic} />
            </ToolbarButton>
            <div style={{ flex: 1 }} />
            <Text size="xs" tone="muted" numeric>1–50 of 1,284</Text>
          </div>
        </Pane>
      </Specimen>
      <Specimen label="Three selected: batch verbs, an open menu, a busy verb, Delete in danger" wide>
        <Pane ground="surface">
          <div style={{ display: "flex", alignItems: "center", gap: 4, height: 48, paddingInline: 5 }}>
            <ToolbarButton size="icon-lg" role="checkbox" aria-checked="mixed" label="Select all">
              <CheckSquare {...ic} data-tone="primary" />
            </ToolbarButton>
            <ToolbarButton size="icon-lg" label="Refreshing" disabled aria-busy>
              <Spinner size="sm" tone="current" />
            </ToolbarButton>
            <Divider />
            <ToolbarButton size="icon-lg" label="Archive">
              <Archive {...ic} />
            </ToolbarButton>
            <ToolbarButton size="icon-lg" label="Delete" tone="danger">
              <Trash2 {...ic} />
            </ToolbarButton>
            <Divider />
            <ToolbarButton size="icon-lg" label="Mark as read">
              <MailOpen {...ic} />
            </ToolbarButton>
            <ToolbarButton size="icon-lg" label="Mark as unread">
              <Mail {...ic} />
            </ToolbarButton>
            <Divider />
            <ToolbarButton size="icon-lg" label="Move to" aria-haspopup="menu" aria-expanded active>
              <FolderInput {...ic} />
            </ToolbarButton>
            <ToolbarButton size="icon-lg" label="Tag" aria-haspopup="menu" aria-expanded={false}>
              <Tag {...ic} />
            </ToolbarButton>
            <Text size="sm" tone="muted" truncate style={{ marginInlineStart: 8 }}>3 selected</Text>
          </div>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function ListBarDemo() {
  return (
    <Specimens>
      <Specimen label="Filter chips: off, on, disabled" wide>
        <Pane ground="surface">
          <ListBar role="group" aria-label="Team filters" style={{ display: "flex", gap: 8, padding: "6px 16px" }}>
            <Chip selected={false}>Open</Chip>
            <Chip selected>Assigned to me</Chip>
            <Chip selected={false}>Mentions me</Chip>
            <Chip selected={false} disabled>With notes</Chip>
          </ListBar>
        </Pane>
      </Specimen>
      <Specimen label="Column titles (tone head)" wide>
        <Pane ground="surface">
          <ListBar tone="head" style={{ display: "flex", gap: 12, padding: "4px 12px" }}>
            <span style={{ width: 200 }}>From</span>
            <span style={{ flex: 1 }}>Subject</span>
            <span style={{ width: 80 }}>Date</span>
            <span style={{ width: 60 }}>Size</span>
          </ListBar>
        </Pane>
      </Specimen>
      <Specimen label="Section header: open, with range and paging arrows" wide>
        <Pane ground="surface">
          <ListBar style={{ display: "flex", alignItems: "center", height: 48, paddingInline: 8 }}>
            <GroupToggle expanded icon={<ChevronUp {...ic} />}>Unread</GroupToggle>
            <div style={{ flex: 1 }} />
            <Text size="xs" tone="muted" numeric style={{ paddingInlineEnd: 4 }}>6–7 of 7</Text>
            <IconButton tone="muted" size="icon" label="Newer">
              <ChevronLeft {...ic} />
            </IconButton>
            <IconButton tone="muted" size="icon" label="Older" disabled>
              <ChevronRight {...ic} />
            </IconButton>
          </ListBar>
          <ListBar style={{ display: "flex", alignItems: "center", height: 48, paddingInline: 8 }}>
            <GroupToggle expanded={false} icon={<ChevronDown {...ic} />}>Everything else</GroupToggle>
          </ListBar>
        </Pane>
      </Specimen>
      <Specimen label="Date groups (size sm): open, folded, disabled" wide>
        <Pane ground="surface">
          <ListBar style={{ display: "flex", alignItems: "center", height: 36, paddingInline: 8 }}>
            <GroupToggle size="sm" expanded icon={<ChevronDown {...ic} />}>Today</GroupToggle>
          </ListBar>
          <ListBar style={{ display: "flex", alignItems: "center", height: 36, paddingInline: 8 }}>
            <GroupToggle size="sm" expanded={false} icon={<ChevronRight {...ic} />}>Yesterday</GroupToggle>
          </ListBar>
          <ListBar style={{ display: "flex", alignItems: "center", height: 36, paddingInline: 8 }}>
            <GroupToggle size="sm" expanded={false} disabled icon={<ChevronRight {...ic} />}>Last month</GroupToggle>
          </ListBar>
        </Pane>
      </Specimen>
      <Specimen label="Secondary with danger tone · quiet muted · tinted icon">
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Button variant="secondary" size="sm" data-tone="danger" leadingIcon={<Trash2 {...ic} data-tone="bad" />}>Delete</Button>
          <Button variant="quiet" size="sm" data-tone="muted">Clear selection</Button>
          <Tag {...ic} data-tint="" style={{ "--xs-tint": "var(--xs-c-ok-fg)" } as CSSProperties} />
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "list-toolbar",
    title: "List toolbar",
    group: "Navigation",
    description: "The one row above a message list: select all, refresh, more, and the batch verbs once rows are ticked.",
    variants: 6,
    Demo: ListToolbarDemo,
    wide: true,
  },
  {
    id: "list-bar",
    title: "List bars and group headers",
    group: "Navigation",
    description: "ListBar strips over the rows (filters, column titles) and GroupToggle headers that fold a group away.",
    variants: 10,
    Demo: ListBarDemo,
    wide: true,
  },
];
