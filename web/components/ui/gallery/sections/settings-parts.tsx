// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: parts of the settings pages (settings lane S2): SwatchPicker (a tag's colour out of the
// palette, rows of shades) and ColorWell (the browser's colour dialog) for a colour of one's own;
// SortableList / SortableRow (rules, tags and folders in the user's order: drag, or MoveButtons);
// RuleLines (a filter rule read as "If … Then …"); CopyInput (a value to paste into another app).
"use client";

import * as React from "react";
import { CopyInput } from "../../copy-input";
import { Field } from "../../field";
import { MoveButtons } from "../../move-buttons";
import { SortableList, SortableRow } from "../../sortable-row";
import { RuleChip, RuleJoin, RuleLine, RuleLines, RulePart } from "../../rule-summary";
import { ColorWell, SwatchPicker, type SwatchOption } from "../../swatch-picker";
import { Switch } from "../../switch";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const HUES = ["#e5484d", "#f76b15", "#ffc53d", "#30a46c", "#12a594", "#0090ff", "#3e63dd", "#8e4ec6", "#d6409f"];
const ROWS: SwatchOption[][] = [
  HUES.map((color, i) => ({ value: `h${i}`, label: `Hue ${i + 1}`, color })),
  HUES.map((color, i) => ({ value: `d${i}`, label: `Hue ${i + 1}, darker`, color: `color-mix(in srgb, ${color} 70%, black)` })),
];

function SwatchPickerDemo() {
  const [value, setValue] = React.useState("h5");
  const [custom, setCustom] = React.useState("#1a73e8");
  return (
    <Specimens>
      <Specimen label="SwatchPicker: two rows of shades, the chosen one ringed; arrows move and choose">
        <Pane>
          <SwatchPicker label="Colour" rows={ROWS} value={value} onChange={setValue} />
          <Text as="p" size="xs" tone="muted">Chosen: {value}</Text>
        </Pane>
      </Specimen>
      <Specimen label="SwatchPicker with a colour of one's own: none ringed; ColorWell under the rows">
        <Pane>
          <SwatchPicker label="Colour" rows={ROWS} value={custom} onChange={setCustom}>
            <div className="flex items-center gap-2">
              <Text size="xs" tone="muted">Custom</Text>
              <ColorWell aria-label="Pick a colour" value={custom.startsWith("#") ? custom : "#000000"} onChange={(e) => setCustom(e.target.value)} />
            </div>
          </SwatchPicker>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function SortableRowDemo() {
  const [items, setItems] = React.useState([
    { id: "a", name: "Newsletters to Reading", on: true },
    { id: "b", name: "Invoices from Acme", on: false },
    { id: "c", name: "Team updates", on: true },
  ]);
  const [dragged, setDragged] = React.useState<number | null>(null);
  const [over, setOver] = React.useState<number | null>(null);
  const move = (from: number, to: number) => setItems((list) => {
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
  });
  return (
    <Specimens>
      <Specimen label="SortableRow: rest, off (dimmed); drag one onto another (drop target ringed, dragged row faded); MoveButtons for the keyboard">
        <Pane>
          <SortableList label="Rules">
            {items.map((item, i) => (
              <SortableRow
                key={item.id}
                dimmed={!item.on}
                dragging={dragged === i}
                dropTarget={over === i && dragged !== i}
                onDragStart={() => setDragged(i)}
                onDragOver={(e) => { e.preventDefault(); setOver(i); }}
                onDrop={() => { if (dragged !== null) move(dragged, i); setDragged(null); setOver(null); }}
                onDragEnd={() => { setDragged(null); setOver(null); }}
              >
                <Switch checked={item.on} aria-label={item.name} onCheckedChange={(on) => setItems((list) => list.map((x) => (x.id === item.id ? { ...x, on } : x)))} />
                <Text size="sm" weight="medium" truncate className="flex-1 min-w-0">{item.name}</Text>
                <MoveButtons index={i} count={items.length} name={item.name} onMove={move} />
              </SortableRow>
            ))}
          </SortableList>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function RuleSummaryDemo() {
  return (
    <Specimens>
      <Specimen label="RuleLines: conditions (info), actions (ok), a period (primary); joiners muted and italic">
        <Pane>
          <Text as="p" size="sm" weight="medium">Vendor reports</Text>
          <RuleLines>
            <RuleLine keyword="If" tone="info">
              <RuleChip><RulePart tone="info">From</RulePart><RulePart muted>contains</RulePart>“reports@acme.example”</RuleChip>
              <RuleJoin>and</RuleJoin>
              <RuleChip><RulePart tone="info">Subject</RulePart><RulePart muted>contains</RulePart>“Monthly”</RuleChip>
              <RuleJoin>(all conditions)</RuleJoin>
            </RuleLine>
            <RuleLine keyword="Then" tone="ok">
              <RuleChip><RulePart tone="ok">Move to</RulePart><RulePart muted>“Vendors”</RulePart></RuleChip>
              <RulePart muted aria-hidden="true">›</RulePart>
              <RuleChip><RulePart tone="ok">Mark as read</RulePart></RuleChip>
            </RuleLine>
            <RuleLine keyword="Active" tone="primary">
              <RuleChip>5 Oct 2026, 08:00 – 16 Oct 2026, 18:00</RuleChip>
              <RuleJoin>(running)</RuleJoin>
            </RuleLine>
          </RuleLines>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function CopyInputDemo() {
  const [copied, setCopied] = React.useState<string | null>(null);
  const copy = (name: string) => { setCopied(name); setTimeout(() => setCopied(null), 2000); };
  return (
    <Specimens>
      <Specimen label="CopyInput in a Field: the Copy button in the trail slot; after a click the tick shows and 'Copied' is read out">
        <Pane>
          <Field label="IMAP server" hint="Port 993, SSL/TLS">
            <CopyInput value="imap.example.org" copied={copied === "imap"} onCopy={() => copy("imap")} copyLabel="Copy IMAP server" copiedLabel="Copied" />
          </Field>
          <Field label="User name">
            <CopyInput value="alice@example.org" copied={copied === "user"} onCopy={() => copy("user")} copyLabel="Copy user name" copiedLabel="Copied" />
          </Field>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "copy-input", title: "Copy input", group: "Inputs", description: "A read-only value with its Copy button at its end (the input's trail slot); the tick and a read-out 'Copied' after a copy.", variants: 1, Demo: CopyInputDemo },
  { id: "rule-summary", title: "Rule summary", group: "Data", description: "A filter rule read as If and Then lines: the keyword in its tone, the parts as small chips on the sunken ground.", variants: 1, Demo: RuleSummaryDemo },
  { id: "sortable-row", title: "Sortable list", group: "Data", description: "Rows in the user's order (filter rules, tags, folders): a drag grip, a drop target, a dimmed row that is off; MoveButtons keep it usable without dragging.", variants: 1, Demo: SortableRowDemo },
  { id: "swatch-picker", title: "Swatch picker", group: "Inputs", description: "One colour out of a palette (a tag's colour): a radio group of round swatches in rows, and a ColorWell for a colour of one's own.", variants: 2, Demo: SwatchPickerDemo },
];
