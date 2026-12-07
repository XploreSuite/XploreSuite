// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Gallery sections: the contacts side (a composed SidebarNav with folding headers, SidebarNavLabel
// sub-lists and rows with a menu button) and a directory list (ListRow rowRole="listitem" holding an
// AvatarCheck).

import { useState } from "react";
import { Book, BookUser, MoreVertical, Share2, Users } from "@/components/icons";
import { Avatar } from "../../avatar";
import { AvatarCheck } from "../../avatar-check";
import { IconButton } from "../../icon-button";
import { ListRow } from "../../list-row";
import { SidebarNav, SidebarNavButton, SidebarNavHeader, SidebarNavLabel, SidebarNavRow } from "../../sidebar-nav";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

function Row({ icon, label, count, current, menu }: { icon: React.ReactNode; label: string; count: number; current?: boolean; menu?: boolean }) {
  return (
    <SidebarNavRow current={current} style={{ paddingInlineStart: 20, paddingInlineEnd: 4 }}>
      <SidebarNavButton aria-current={current ? "true" : undefined} style={{ alignSelf: "stretch" }}>
        <span className="xs-sidenav-glyph">{icon}</span>
        <span className="xs-sidenav-lbl">{label}</span>
        <span className="xs-sidenav-counts">
          <span className="xs-sidenav-count">{count}</span>
        </span>
      </SidebarNavButton>
      {menu ? (
        <IconButton label={`Actions for ${label}`} tone="muted">
          <MoreVertical />
        </IconButton>
      ) : null}
    </SidebarNavRow>
  );
}

function ContactsSideDemo() {
  const [open, setOpen] = useState({ books: true, shared: true });
  return (
    <Specimens>
      <Specimen label="All contacts current; Address books with a shared sub-list; rows with their menu button">
        <Pane ground="surface2" style={{ width: 256, padding: "4px 0" }}>
          <SidebarNav label="Contacts">
            <SidebarNavRow current style={{ paddingInlineStart: 12 }}>
              <SidebarNavButton aria-current="true" style={{ alignSelf: "stretch" }}>
                <span className="xs-sidenav-glyph"><BookUser className="xs-ic" /></span>
                <span className="xs-sidenav-lbl">All contacts</span>
                <span className="xs-sidenav-counts"><span className="xs-sidenav-count">128</span></span>
              </SidebarNavButton>
            </SidebarNavRow>
            <SidebarNavHeader label="Address books" expanded={open.books} onToggle={() => setOpen((o) => ({ ...o, books: !o.books }))} />
            {open.books ? (
              <>
                <Row icon={<Book className="xs-ic" />} label="Personal" count={96} menu />
                <SidebarNavLabel icon={<Share2 className="xs-ic" data-size="xs" aria-hidden="true" />}>Shared by Asha</SidebarNavLabel>
                <Row icon={<Book className="xs-ic" />} label="Kochi office" count={32} menu />
              </>
            ) : null}
            <SidebarNavHeader label="Groups" expanded={open.shared} onToggle={() => setOpen((o) => ({ ...o, shared: !o.shared }))} />
            {open.shared ? <Row icon={<Users className="xs-ic" />} label="Family" count={7} menu /> : null}
          </SidebarNav>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

const PEOPLE = [
  { name: "Asha Menon", email: "asha@example.org", checked: true },
  { name: "Ravi Pillai", email: "ravi@example.org", open: true },
  { name: "Finance team", email: "finance@example.org" },
];

function DirectoryListDemo() {
  return (
    <Specimens>
      <Specimen label="Rows that hold their own checkbox: one ticked, one open" wide>
        <Pane ground="surface" style={{ padding: 0 }}>
          <div role="list" aria-label="Directory">
            {PEOPLE.map((p) => (
              <ListRow key={p.email} rowRole="listitem" layout="free" data-selected={p.open ? "" : undefined} checked={p.checked}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <AvatarCheck checked={!!p.checked} label={`Select ${p.name}`}>
                    <Avatar name={p.name} email={p.email} size="sm" />
                  </AvatarCheck>
                  <div style={{ minWidth: 0 }}>
                    <Text as="div" size="sm" weight="medium" truncate>{p.name}</Text>
                    <Text as="div" size="xs" tone="muted" truncate>{p.email}</Text>
                  </div>
                </div>
              </ListRow>
            ))}
          </div>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "contacts-side",
    title: "Contacts side",
    group: "Navigation",
    description: "A composed SidebarNav: places with counts, folding SidebarNavHeader sections, a SidebarNavLabel sub-list and rows with a menu button.",
    variants: 4,
    Demo: ContactsSideDemo,
  },
  {
    id: "directory-list",
    title: "Directory list",
    group: "Data",
    description: "ListRow rowRole=\"listitem\" in a role=\"list\": a row that holds its own AvatarCheck; data-selected for the open one, checked for a ticked one.",
    variants: 3,
    Demo: DirectoryListDemo,
  },
];
