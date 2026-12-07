// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Gallery sections: the contacts list (ListRow rowRole="option" rows under a sticky ListLetter, one
// open, one ticked, one whose menu is open), its filters (FilterPanel, TriStateChip in its three
// states, CornerCount on the filter button) and the app ground (.xs-app-ground, .xs-app-card).

import { useState } from "react";
import { Filter, Image as ImageIcon, Mail, Phone } from "@/components/icons";
import { Avatar } from "../../avatar";
import { Checkbox } from "../../checkbox";
import { CornerCount, FilterPanel, ListLetter, TriStateChip } from "../../contacts";
import { ListRow } from "../../list-row";
import { Text } from "../../text";
import { ToolbarSearchAction } from "../../toolbar";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const PEOPLE = [
  { id: "a1", letter: "A", name: "Asha Menon", email: "asha@example.org", open: true },
  { id: "a2", letter: "A", name: "Arjun Nair", email: "arjun@example.org", checked: true },
  { id: "r1", letter: "R", name: "Ravi Pillai", email: "ravi@example.org", menu: true },
];

function ContactListDemo() {
  const selecting = PEOPLE.some((p) => p.checked);
  return (
    <Specimens>
      <Specimen label="Rows under their letter: one open, one ticked, one whose menu is open" wide>
        <Pane ground="surface" style={{ padding: 0, height: 220, overflow: "auto" }}>
          <div role="listbox" aria-label="Contacts" aria-multiselectable>
            {["A", "R"].map((letter) => (
              <section key={letter} role="group" aria-label={letter}>
                <ListLetter style={{ position: "sticky", top: 0, zIndex: 1, padding: "2px 16px" }}>{letter}</ListLetter>
                <div className="xs-rows">
                  {PEOPLE.filter((p) => p.letter === letter).map((p) => (
                    <ListRow
                      key={p.id}
                      rowRole="option"
                      layout="free"
                      aria-selected={!!p.open || !!p.checked}
                      tabIndex={p.open ? 0 : -1}
                      checked={p.checked}
                      data-menu-open={p.menu || undefined}
                      style={{ paddingInline: 16 }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        {selecting ? <Checkbox checked={!!p.checked} aria-label={`Select ${p.name}`} /> : null}
                        <Avatar name={p.name} email={p.email} size="sm" />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <span className="xs-row-from">{p.name}</span>
                          <span className="xs-row-snip">{p.email}</span>
                        </div>
                      </div>
                    </ListRow>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function ContactFiltersDemo() {
  const [email, setEmail] = useState<boolean | null>(true);
  const [phone, setPhone] = useState<boolean | null>(false);
  const [photo, setPhoto] = useState<boolean | null>(null);
  const cycle = (v: boolean | null) => (v === null ? true : v ? false : null);
  const on = [email, phone, photo].filter((v) => v !== null).length;
  return (
    <Specimens>
      <Specimen label="The filter button with its count; the panel with chips on, off and any" wide>
        <Pane ground="surface" style={{ padding: 0 }}>
          <div style={{ display: "flex", padding: 12 }}>
            <ToolbarSearchAction aria-label="Filters" title="Filters" active={on > 0}>
              <Filter className="xs-ic" />
              {on > 0 ? <CornerCount value={on} /> : null}
            </ToolbarSearchAction>
          </div>
          <FilterPanel label="Filters">
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 16px" }}>
              <Text size="md" weight="medium">Filters</Text>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <TriStateChip value={email} icon={<Mail className="xs-ic" />} onClick={() => setEmail(cycle)}>Has email</TriStateChip>
                <TriStateChip value={phone} icon={<Phone className="xs-ic" />} onClick={() => setPhone(cycle)}>Has phone</TriStateChip>
                <TriStateChip value={photo} icon={<ImageIcon className="xs-ic" />} onClick={() => setPhoto(cycle)}>Has photo</TriStateChip>
              </div>
            </div>
          </FilterPanel>
        </Pane>
      </Specimen>
      <Specimen label="The app ground, plain and as Mountain View's canvas">
        <div style={{ display: "flex", gap: 12 }}>
          <div className="xs-app-ground" style={{ width: 120, height: 64, padding: 8 }}><Text size="xs">Ground</Text></div>
          <div className="xs-app-ground" data-canvas="" style={{ width: 120, height: 64, padding: 8 }}><Text size="xs">Canvas</Text></div>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "contact-list",
    title: "Contact list",
    group: "Data",
    description: "ListRow rowRole=\"option\" rows of a listbox the screen manages, grouped under a sticky ListLetter; selected, ticked (data-checked) and menu-open (data-menu-open) states.",
    variants: 4,
    Demo: ContactListDemo,
  },
  {
    id: "contact-filters",
    title: "List filters",
    group: "Data",
    description: "FilterPanel under a list toolbar, TriStateChip (on, off, any), CornerCount on the filter button; the app ground .xs-app-ground with data-canvas.",
    variants: 6,
    Demo: ContactFiltersDemo,
  },
];
