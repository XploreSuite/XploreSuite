// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: the rich-text editor's formatting bar on the office Toolbar look (the mail
// composer, the signature editor) with its pickers drawn open inline, and the proofreading parts.
"use client";
import * as React from "react";
import {
  Baseline as IconBaseline,
  Bold as IconBold,
  Ellipsis as IconMore,
  Highlighter as IconHighlighter,
  Italic as IconItalic,
  Link as IconLink,
  List as IconList,
  RemoveFormatting as IconClear,
  Table as IconTable,
  Underline as IconUnderline,
  Undo as IconUndo,
} from "@/components/icons";
import { IconButton } from "../../icon-button";
import { ToolbarSeparator } from "../../office-toolbar";
import { MenuPanel, MenuPanelItem, MenuPanelSeparator } from "../../dropdown-menu";
import { PopoverPanel } from "../../popover";
import { ColorSwatch, FontSizeGlyph, GridSizePicker, SwatchGrid, ToolbarColorMark } from "../../editor-toolbar";
import { IssueCard, IssueKindDot, IssueRow, issueMarkAttrs, type IssueKind } from "../../proofreading";
import { Text } from "../../text";
import { Button } from "../../button";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

const COLOURS: Array<[string, string]> = [
  ["#000000", "Black"], ["#5f6368", "Dark grey"], ["#9aa0a6", "Grey"], ["#c5221f", "Dark red"],
  ["#e8710a", "Orange"], ["#f9ab00", "Yellow"], ["#188038", "Green"], ["#1967d2", "Blue"],
  ["#7627bb", "Purple"], ["#c2185b", "Dark pink"], ["#795548", "Brown"], ["#fa5252", "Red"],
  ["#fd7e14", "Light orange"], ["#40c057", "Light green"], ["#4dabf7", "Light blue"], ["#e64980", "Pink"],
];

function Bar({ float, size, colour, highlight }: { float?: boolean; size?: string; colour?: string; highlight?: string }) {
  const [bold, setBold] = React.useState(true);
  return (
    <div className="xs-otb" role="toolbar" aria-label={float ? "Formatting (pinned to the bottom)" : "Formatting"} data-float={float ? "" : undefined}>
      <IconButton label={size ? `Font size: ${size}` : "Font size"} data-active={size ? "" : undefined} aria-haspopup="menu" aria-expanded={false}>
        <FontSizeGlyph size={size} />
      </IconButton>
      <ToolbarSeparator />
      <IconButton label="Bold" pressed={bold} onClick={() => setBold((b) => !b)}><IconBold {...ic} /></IconButton>
      <IconButton label="Italic" pressed={false}><IconItalic {...ic} /></IconButton>
      <IconButton label="Underline" pressed={false}><IconUnderline {...ic} /></IconButton>
      <IconButton label="Text colour" data-active={colour ? "" : undefined} aria-haspopup="menu" aria-expanded={false}>
        <ToolbarColorMark kind="text" color={colour ?? null}><IconBaseline {...ic} /></ToolbarColorMark>
      </IconButton>
      <IconButton label="Highlight" data-active={highlight ? "" : undefined} aria-haspopup="menu" aria-expanded={false}>
        <ToolbarColorMark kind="bar" color={highlight ?? null}><IconHighlighter {...ic} /></ToolbarColorMark>
      </IconButton>
      <ToolbarSeparator />
      <IconButton label="Bulleted list" pressed={false}><IconList {...ic} /></IconButton>
      <IconButton label="Link" data-active="" aria-haspopup="dialog" aria-expanded={false}><IconLink {...ic} /></IconButton>
      <IconButton label="Table" aria-haspopup="dialog" aria-expanded={false}><IconTable {...ic} /></IconButton>
      <IconButton label="Undo" disabled><IconUndo {...ic} /></IconButton>
      <IconButton label="More formatting" aria-haspopup="dialog" aria-expanded={false}><IconMore {...ic} /></IconButton>
    </div>
  );
}

function EditorBarDemo() {
  return (
    <Specimens>
      <Specimen label="Composer bar at rest: Bold on, Undo disabled, the link set" wide>
        <Bar />
      </Specimen>
      <Specimen label="Values set: size 18, text colour dark red, highlight yellow" wide>
        <Bar size="18" colour="#c5221f" highlight="#f9ab00" />
      </Specimen>
      <Specimen label="Pinned to the bottom of the writing area (floating card)" wide>
        <Bar float />
      </Specimen>
      <Specimen label="Body that failed validation">
        <div className="xs-editor" data-invalid="" style={{ minBlockSize: 72 }}>
          <Bar />
        </div>
      </Specimen>
    </Specimens>
  );
}

function PickersDemo() {
  return (
    <Specimens>
      <Specimen label="Font size menu open (14 chosen)">
        <MenuPanel label="Font size" style={{ minInlineSize: 120 }}>
          {["12px", "14px", "18px", "24px"].map((s) => (
            <MenuPanelItem key={s} kind="radio" checked={s === "14px"} highlighted={s === "18px"} style={{ fontSize: s, lineHeight: 1.4 }}>
              {s}
            </MenuPanelItem>
          ))}
          <MenuPanelSeparator />
          <MenuPanelItem icon={<IconClear {...ic} />}>Default size</MenuPanelItem>
        </MenuPanel>
      </Specimen>
      <Specimen label="Colour palette open (dark red chosen)">
        <MenuPanel label="Text colour" className="w-auto" style={{ minInlineSize: 0 }}>
          <SwatchGrid columns={8}>
            {COLOURS.map(([c, name]) => (
              <ColorSwatch key={c} color={c} label={name} checked={c === "#c5221f"} />
            ))}
          </SwatchGrid>
          <MenuPanelSeparator />
          <MenuPanelItem icon={<IconClear {...ic} />}>Remove colour</MenuPanelItem>
        </MenuPanel>
      </Specimen>
      <Specimen label="Table size picker (point to choose; 3 × 4 shown on hover)">
        <PopoverPanel aria-label="Table" className="w-auto p-2">
          <GridSizePicker rows={6} columns={8} cellLabel={(r, c) => `${r} rows by ${c} columns`} hint="Pick a size" onPick={() => {}} />
        </PopoverPanel>
      </Specimen>
    </Specimens>
  );
}

const KINDS: Array<[IssueKind, string]> = [["spelling", "Spelling"], ["grammar", "Grammar"], ["style", "Style"], ["other", "Other"]];

function ProofreadingDemo() {
  return (
    <Specimens>
      <Specimen label="Underline marks by kind (wavy, double, dotted, dashed) and the active one" wide>
        <p className="xs-prose">
          Dear Anjali, the <span {...markProps("spelling")}>cardamon</span> shipment for Kovalam Spice <span {...markProps("grammar")}>are</span> ready.
          The invoice of ₹1,42,380 is <span {...markProps("style")}>very very</span> close to the quote, <span {...markProps("other", true)}>w.r.t</span> the
          rate agreed at 10:42 IST.
        </p>
      </Specimen>
      <Specimen label="Kind dots, each with its name">
        <div className="flex flex-col gap-2">
          {KINDS.map(([k, name]) => (
            <Text key={k} size="sm" className="flex items-center gap-2"><IssueKindDot kind={k} />{name}</Text>
          ))}
        </div>
      </Specimen>
      <Specimen label="Issues panel rows (hover / focus to see the states)">
        <div className="flex flex-col gap-1" style={{ inlineSize: 300 }}>
          <IssueRow aria-label="cardamon: possible spelling mistake, cardamom (Spelling)">
            <IssueKindDot kind="spelling" />
            <Text size="sm" className="min-w-0 flex-1">
              <Text weight="medium">cardamon</Text> → cardamom
              <Text size="xs" tone="muted" className="block truncate">Spelling · Possible spelling mistake</Text>
            </Text>
          </IssueRow>
          <IssueRow aria-label="are: subject and verb disagree, is (Grammar)">
            <IssueKindDot kind="grammar" />
            <Text size="sm" className="min-w-0 flex-1">
              <Text weight="medium">are</Text> → is
              <Text size="xs" tone="muted" className="block truncate">Grammar · Subject and verb disagree</Text>
            </Text>
          </IssueRow>
        </div>
      </Specimen>
      <Specimen label="Plain-text issue card with its actions">
        <IssueCard tabIndex={-1} style={{ inlineSize: 300 }}>
          <div className="flex flex-col gap-2">
            <Text as="p" size="sm"><Text weight="semibold">cardamon</Text>: Possible spelling mistake</Text>
            <div className="flex flex-wrap gap-1">
              <Button variant="secondary" size="sm">cardamom</Button>
            </div>
            <div className="flex flex-wrap gap-1 border-t pt-2">
              <Button variant="quiet" size="sm">Ignore</Button>
              <Button variant="quiet" size="sm">Add to dictionary</Button>
            </div>
          </div>
        </IssueCard>
      </Specimen>
    </Specimens>
  );
}

function markProps(kind: IssueKind, active = false) {
  const { class: className, ...rest } = issueMarkAttrs(kind, active);
  return { className, ...rest };
}

export const sections: GallerySection[] = [
  { id: "editor-toolbar", title: "Editor toolbar", group: "Office chrome", description: "The rich-text editor's formatting bar on the office toolbar: pressed and set states, colour previews, the font-size face, pinned to the bottom, invalid.", variants: 4, Demo: EditorBarDemo, wide: true },
  { id: "editor-pickers", title: "Editor toolbar pickers", group: "Office chrome", description: "Font size menu, colour palette and table size grid, drawn open.", variants: 3, Demo: PickersDemo, wide: true },
  { id: "proofreading", title: "Proofreading", group: "Inputs", description: "Underline marks by kind, kind dots, the issues panel rows and the plain-text issue card.", variants: 4, Demo: ProofreadingDemo, wide: true },
];
