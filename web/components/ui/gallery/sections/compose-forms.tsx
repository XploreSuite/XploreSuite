// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: compose forms (compose-forms.tsx, the template and identity forms) and the tab
// strip without Radix (tabs.tsx TabStrip / TabButton, the template manager's lists).
import * as React from "react";
import { Bold, Italic, Link } from "@/components/icons";
import { EditorFrame } from "../../compose-forms";
import { IconButton } from "../../icon-button";
import { TabButton, TabStrip, TabsCount } from "../../tabs";
import { Text } from "../../text";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function FramedEditor({ invalid, disabled, label }: { invalid?: boolean; disabled?: boolean; label: string }) {
  return (
    <EditorFrame invalid={invalid} disabled={disabled} style={{ width: 360 }}>
      <div className="xs-otb" role="toolbar" aria-label={`${label} formatting`}>
        <IconButton label="Bold" pressed disabled={disabled}><Bold {...ic} /></IconButton>
        <IconButton label="Italic" disabled={disabled}><Italic {...ic} /></IconButton>
        <IconButton label="Link" disabled={disabled}><Link {...ic} /></IconButton>
      </div>
      <div role="textbox" aria-label={label} aria-multiline="true" aria-invalid={invalid || undefined} tabIndex={disabled ? -1 : 0} style={{ padding: "10px 12px", minHeight: 64 }}>
        Anita Menon
        <br />
        Kovalam Spice · +91 98470 12345
      </div>
    </EditorFrame>
  );
}

function EditorFrameDemo() {
  return (
    <Specimens>
      <Specimen label="Rest (focus inside: the field ring)">
        <FramedEditor label="Signature" />
      </Specimen>
      <Specimen label="Invalid (signature too long)">
        <div>
          <FramedEditor label="Signature, too long" invalid />
          <Text as="p" size="xs" tone="bad" numeric style={{ marginTop: 4 }}>2,104 of 2,047 bytes: too long to save</Text>
        </div>
      </Specimen>
      <Specimen label="Disabled (saving)">
        <FramedEditor label="Signature, saving" disabled />
      </Specimen>
    </Specimens>
  );
}

function TabStripDemo() {
  const lists = [
    { id: "mine", name: "My templates", count: 12 },
    { id: "team", name: "Accounts team", count: 4 },
    { id: "org", name: "Kovalam Spice", count: 7 },
  ];
  const [current, setCurrent] = React.useState("mine");
  return (
    <Specimens>
      <Specimen label="Small (dialogs): selected, rest, disabled">
        <TabStrip aria-label="Template lists" size="sm">
          {lists.map((l) => (
            <TabButton key={l.id} selected={current === l.id} onClick={() => setCurrent(l.id)}>
              {l.name} <TabsCount>{l.count}</TabsCount>
            </TabButton>
          ))}
          <TabButton selected={false} disabled>
            Archived
          </TabButton>
        </TabStrip>
      </Specimen>
      <Specimen label="Medium">
        <TabStrip aria-label="Addresses">
          <TabButton selected>Sending</TabButton>
          <TabButton selected={false}>Reply only</TabButton>
        </TabStrip>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "editor-frame",
    title: "Editor frame",
    group: "Inputs",
    description: "A rich text editor (signature, template body) drawn as a field: rest, invalid, disabled.",
    variants: 3,
    Demo: EditorFrameDemo,
  },
  {
    id: "tab-strip",
    title: "Tab strip",
    group: "Navigation",
    description: "Tabs the screen drives itself (TabStrip, TabButton): the TabsList look without Radix, sm and md, disabled.",
    variants: 4,
    Demo: TabStripDemo,
  },
];
