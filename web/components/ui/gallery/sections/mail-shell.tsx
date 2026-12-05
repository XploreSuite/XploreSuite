// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Gallery sections: the mail app shell (lane L4): the folder column composed from SidebarNav parts
// (expanded and folded), the rail's footer parts (storage ring and card, accounts, tools) and the
// phone tab bar.
import * as React from "react";
import {
  Archive, Ban, BellOff, ChevronsLeft, File, Folder, Inbox, Keyboard, Accessibility, LogOut, Plus, Send, Settings, Tag, Trash2, Palmtree, PenSquare,
} from "@/components/icons";
import type { GallerySection } from "../types";
import {
  SidebarNav, SidebarNavButton, SidebarNavHeader, SidebarNavNote, SidebarNavNoteButton, SidebarNavRow, SidebarNavSeparator, SidebarNavTwisty,
} from "../../sidebar-nav";
import { RailAccount, RailItemButton, RailQuota } from "../../rail-parts";
import { AvatarFace } from "../../avatar";
import { Button } from "../../button";
import { IconButton } from "../../icon-button";
import { PopoverPanel } from "../../popover";
import { Progress } from "../../progress";
import { Text } from "../../text";
import { AppIcon } from "../../app-icons";

type Row = {
  id: string; label: string; Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; tint?: string;
  unread?: number; total?: number; depth?: number; children?: boolean; open?: boolean; muted?: boolean; drop?: boolean;
};

const ROWS: Row[] = [
  { id: "inbox", label: "Inbox", Icon: Inbox, tint: "inbox", unread: 12, total: 1842 },
  { id: "drafts", label: "Drafts", Icon: File, tint: "drafts", total: 3 },
  { id: "sent", label: "Sent", Icon: Send, tint: "sent" },
  { id: "archive", label: "Archive", Icon: Archive, tint: "archive" },
  { id: "junk", label: "Junk", Icon: Ban, tint: "junk", unread: 4 },
  { id: "trash", label: "Trash", Icon: Trash2 },
];
const MINE: Row[] = [
  { id: "gst", label: "GST filings", Icon: Folder, children: true, open: true, unread: 2 },
  { id: "q3", label: "Q3 2026", Icon: Folder, depth: 1, drop: true },
  { id: "vendors", label: "Vendors", Icon: Folder, children: true, open: false, muted: true },
];

function FolderRow({ row, current, folded }: { row: Row; current?: boolean; folded?: boolean }) {
  const name = row.unread ? `${row.label}, ${row.unread} unread` : undefined;
  return (
    <SidebarNavRow current={current} drop={row.drop ? "ok" : null} clickable>
      {current && folded ? <span aria-hidden="true" className="xs-sidenav-mark" /> : null}
      {!folded && (
        <div className="flex items-center" style={{ paddingInlineStart: 4 + (row.depth ?? 0) * 12 }}>
          {row.children ? (
            <SidebarNavTwisty expanded={!!row.open} label={`${row.open ? "Collapse" : "Expand"} ${row.label}`} />
          ) : (
            <div className="xs-sidenav-twisty-gap" aria-hidden />
          )}
        </div>
      )}
      <SidebarNavButton aria-current={current ? "page" : undefined} aria-label={name ?? (folded ? row.label : undefined)} title={folded ? row.label : undefined}>
        <span className="xs-sidenav-glyph"><row.Icon className="xs-ic" data-tint={row.tint} aria-hidden /></span>
        {folded ? (
          row.unread ? <span aria-hidden="true" className="xs-sidenav-badge">{row.unread}</span> : null
        ) : (
          <>
            <span className="xs-sidenav-lbl">{row.label}</span>
            {row.muted ? <BellOff className="xs-ic xs-sidenav-muted" data-size="xs" aria-label="Notifications off" /> : null}
          </>
        )}
      </SidebarNavButton>
      {!folded && (row.unread || row.total) ? (
        <span className="xs-sidenav-counts">
          {row.unread ? <span className="xs-sidenav-count" data-tone="unread" aria-hidden="true">{row.unread}</span> : null}
          {row.unread && row.total ? <span className="xs-sidenav-count" aria-hidden="true">/</span> : null}
          {row.total ? <span className="xs-sidenav-count">{row.total.toLocaleString("en-IN")}</span> : null}
        </span>
      ) : null}
      {!folded && row.children && !row.open ? <span aria-hidden="true" className="xs-sidenav-dot" data-size="sm" /> : null}
    </SidebarNavRow>
  );
}

function FolderColumnDemo() {
  return (
    <div className="flex gap-6 items-start flex-wrap">
      <div className="xs-sidenav-col" style={{ width: 260, height: 520 }}>
        <div className="xs-sidenav-colhead flex items-center gap-1 px-2" style={{ height: 56 }}>
          <IconButton size="icon" tone="muted" label="Fold the folders"><ChevronsLeft className="xs-ic" data-size="sm" /></IconButton>
          <Button variant="primary" className="flex-1 justify-start" leadingIcon={<PenSquare className="xs-ic" data-size="sm" />}>Compose</Button>
        </div>
        <SidebarNavNote tone="warn">
          <SidebarNavNoteButton><Palmtree className="xs-ic" data-size="xs" /><span className="xs-sidenav-lbl">Auto-reply is on</span></SidebarNavNoteButton>
          <Button variant="ghost" size="sm">Turn off</Button>
        </SidebarNavNote>
        <SidebarNav label="Folders (gallery)" className="px-1 overflow-y-auto">
          <SidebarNavHeader
            label="Folders"
            expanded
            onToggle={() => {}}
            className="px-1 pt-2"
            actions={<IconButton label="Folder settings" size="icon-sm" tone="muted"><Settings className="xs-ic" data-size="xs" /></IconButton>}
          />
          {ROWS.map((r) => <FolderRow key={r.id} row={r} current={r.id === "inbox"} />)}
          <SidebarNavHeader label="Your folders" expanded onToggle={() => {}} className="px-1 pt-4"
            actions={<IconButton label="New folder" size="icon-sm" tone="muted"><Plus className="xs-ic" data-size="xs" /></IconButton>} />
          {MINE.map((r) => <FolderRow key={r.id} row={r} />)}
          <SidebarNavHeader label="accounts@kovalamspice.in" sub expanded={false} onToggle={() => {}} dropLine="before" className="px-2 pt-2" />
          <SidebarNavHeader label="Tags" expanded onToggle={() => {}} className="px-1 pt-4" />
          <SidebarNavRow clickable>
            <div className="flex items-center" style={{ paddingInlineStart: 4 }}><div className="xs-sidenav-twisty-gap" aria-hidden /></div>
            <SidebarNavButton>
              <span className="xs-sidenav-glyph"><span className="xs-sidenav-swatch" style={{ "--xs-swatch": "var(--xs-c-warn-fg)" } as React.CSSProperties} /></span>
              <span className="xs-sidenav-lbl">Urgent</span>
            </SidebarNavButton>
          </SidebarNavRow>
          <SidebarNavRow clickable>
            <div className="flex items-center" style={{ paddingInlineStart: 4 }}><div className="xs-sidenav-twisty-gap" aria-hidden /></div>
            <SidebarNavButton>
              <span className="xs-sidenav-glyph"><span className="xs-sidenav-tagic" style={{ color: "var(--xs-c-ok-fg)" }}><Tag className="xs-ic" aria-hidden /></span></span>
              <span className="xs-sidenav-lbl">Paid</span>
            </SidebarNavButton>
          </SidebarNavRow>
        </SidebarNav>
      </div>
      <div className="xs-sidenav-col" style={{ width: 48, height: 520 }}>
        <SidebarNav label="Folders folded (gallery)" folded className="py-1">
          {ROWS.map((r) => <FolderRow key={r.id} row={r} current={r.id === "drafts"} folded />)}
          <SidebarNavSeparator />
          {MINE.slice(0, 1).map((r) => <FolderRow key={r.id} row={r} folded />)}
        </SidebarNav>
      </div>
      <SidebarNavNote ruled style={{ width: 260 }}>
        <span className="xs-sidenav-lbl flex-1">Demo mode: sample data</span>
      </SidebarNavNote>
    </div>
  );
}

function RailFooterDemo() {
  return (
    <div className="flex gap-6 items-end flex-wrap">
      <div className="xs-rail" style={{ height: 460, alignItems: "center" }}>
        <Button variant="primary" size="lg" className="w-10 px-0 justify-center" aria-label="Compose" leadingIcon={<PenSquare className="xs-ic" />} />
        <div className="xs-rail-sep" aria-hidden="true" />
        <RailItemButton aria-label="Add app"><span className="xs-app-ic"><Plus className="xs-ic" aria-hidden /></span><span className="xs-app-lbl" aria-hidden="true">Add app</span></RailItemButton>
        <div className="xs-rail-end" style={{ alignItems: "center" }}>
          <IconButton size="icon-lg" surface="rail" label="Accessibility"><Accessibility className="xs-ic" /></IconButton>
          <IconButton size="icon-lg" surface="rail" label="Keyboard shortcuts"><Keyboard className="xs-ic" /></IconButton>
          <RailQuota label="Storage" percent={38} level="ok" />
          <RailQuota label="Storage nearly full" percent={86} level="warn" expanded />
          <RailQuota label="Storage full" percent={100} level="bad" />
          <div className="xs-rail-sep w-8" aria-hidden="true" />
          <RailAccount current name="Anjali Nair" initials="AN"><AvatarFace size="sm" initials="AN" /></RailAccount>
          <RailAccount name="Accounts desk" initials="AD"><AvatarFace size="sm" initials="AD" /></RailAccount>
          <RailAccount add aria-label="Add account"><Plus className="xs-ic" data-size="xs" /></RailAccount>
          <IconButton size="icon" surface="rail" label="Sign out"><LogOut className="xs-ic" data-size="sm" /></IconButton>
        </div>
      </div>
      <PopoverPanel aria-label="Storage" className="w-52">
        <div className="xs-rail-quota-card">
          <Text weight="semibold">Storage</Text>
          <dl>
            <dt>Used</dt><dd>8.6 GB</dd>
            <dt>Free</dt><dd>1.4 GB</dd>
            <dt>Total</dt><dd>10 GB</dd>
          </dl>
          <Progress value={86} label="Storage" size="sm" tone="warn" />
          <Text size="xs" tone="muted" numeric>86% used</Text>
        </div>
      </PopoverPanel>
    </div>
  );
}

function TabBarDemo() {
  const apps = [["mail", "Mail", 12], ["calendar", "Calendar", 0], ["contacts", "Contacts", 0], ["files", "Files", 0]] as const;
  return (
    <nav className="xs-rail" data-orientation="horizontal" data-tabbar="" aria-label="Apps (tab bar)" style={{ width: 360 }}>
      <div className="xs-rail-tabscroll" style={{ flex: "1 1 auto" }}>
        {apps.map(([id, label, n], i) => (
          <a key={id} href="#tabbar" className="xs-app" data-app={id} aria-current={i === 0 ? "page" : undefined} aria-label={n ? `${label}, ${n} unread` : label}>
            <span className="xs-app-lbl" aria-hidden="true">{label}</span>{" "}
            <span className="xs-app-ic"><AppIcon app={id} size="lg" />{n ? <span className="xs-app-badge" aria-hidden="true">{n}</span> : null}</span>
          </a>
        ))}
      </div>
      <a href="#tabbar" className="xs-app flex-none" data-app="settings" style={{ flexBasis: 52 }}>
        <span className="xs-app-lbl">Settings</span>
        <span className="xs-app-ic"><AppIcon app="settings" size="lg" /></span>
      </a>
    </nav>
  );
}

export const sections: GallerySection[] = [
  { id: "mail-folder-column", title: "Folder column", group: "App shell", description: "SidebarNav composed from parts: header with actions, rows with expand, counts, role tints, drop target, muted, notes; folded column with badges and the current bar.", variants: 12, Demo: FolderColumnDemo, wide: true },
  { id: "mail-rail-footer", title: "App rail footer", group: "App shell", description: "Compose, added apps, tools, storage ring (ok, warn, full) and its card, accounts (current, other, add), sign out.", variants: 10, Demo: RailFooterDemo, wide: true },
  { id: "mail-tab-bar", title: "Phone tab bar", group: "App shell", description: "The app rail at the bottom of a phone: labels under icons, the current app, an unread count.", variants: 3, Demo: TabBarDemo },
];
