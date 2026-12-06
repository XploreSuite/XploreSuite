// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: pickers and menu panels used from the list (tag picker, rules panel, move targets,
// classification label picker, results from elsewhere above a search).
"use client";

import * as React from "react";
import {
  Archive as IconArchive,
  Ban as IconBan,
  Filter as IconFilter,
  Folder as IconFolder,
  FolderInput as IconFolderInput,
  GripHorizontal as IconGrip,
  Inbox as IconInbox,
  LabelIcon,
  MailOpen as IconMailOpen,
  Plus as IconPlus,
  Send as IconSend,
} from "@/components/icons";
import { MenuPanel } from "../../dropdown-menu";
import { ContextMenuItems } from "../../context-menu";
import { OptionGroup, OptionList, OptionRow, OptionSeparator } from "../../option-list";
import { PickerRow, PickerStaticRow } from "../../picker-row";
import { PickerTrigger } from "../../picker-trigger";
import { PopoverPanel } from "../../popover";
import { ResultRow, ResultTitle, ResultsBar, ResultsBlock, ResultsTitle, ScoreBars } from "../../results-block";
import { SearchField } from "../../search-field";
import { Separator } from "../../separator";
import { Skeleton } from "../../skeleton";
import { Spinner } from "../../spinner";
import { SwatchDot } from "../../swatch-dot";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

/* Tag colours as data (the user's palette is a class in the app; the gallery shows the custom-colour form). */
const TAGS = [
  { id: "invoices", name: "Invoices", color: "#c5221f", state: "on" as const },
  { id: "suppliers", name: "Suppliers", color: "#1e6f3d", state: "some" as const },
  { id: "kitchen", name: "Resort kitchens", color: "#d97706", state: "off" as const },
  { id: "gst", name: "GST filings 2026", color: "#5b3fd1", state: "off" as const },
];

function TagPickerDemo() {
  const [query, setQuery] = React.useState("");
  return (
    <Specimens>
      <Specimen label="Tag picker: on, on for some, off, filter, new tag">
        {/* A menu owns only its rows: the filter sits in the panel (a group) above the menu, not in it. */}
        <MenuPanel role="group" aria-orientation={undefined} label="Tags" style={{ width: 260 }}>
          <div className="px-1 pb-1">
            <SearchField size="sm" value={query} onValueChange={setQuery} placeholder="Find a tag" aria-label="Find a tag" />
          </div>
          <ContextMenuItems label="Tags">
            {TAGS.map((tag) => (
              <PickerRow
                key={tag.id}
                role="menuitemcheckbox"
                aria-checked={tag.state === "on" ? true : tag.state === "some" ? "mixed" : false}
                data-selected={tag.state === "on" ? "true" : undefined}
                icon={<SwatchDot color={tag.color} />}
                mark={tag.state === "on" ? "check" : tag.state === "some" ? "mixed" : null}
              >
                {tag.name}
              </PickerRow>
            ))}
            <Separator className="my-1" />
            <PickerRow muted icon={<IconPlus {...ic} />}>New tag</PickerRow>
          </ContextMenuItems>
        </MenuPanel>
      </Specimen>
      <Specimen label="Touch rows (the phone sheet)">
        <MenuPanel label="Tags" style={{ width: 260 }}>
          {TAGS.slice(0, 2).map((tag) => (
            <PickerRow key={tag.id} size="touch" role="menuitemcheckbox" aria-checked={tag.state === "on"} icon={<SwatchDot color={tag.color} size="lg" />} mark={tag.state === "on" ? "check" : null}>
              {tag.name}
            </PickerRow>
          ))}
        </MenuPanel>
      </Specimen>
      <Specimen label="Swatch dots: sm, md, lg, none, ring (a cancelled event)">
        <div className="flex items-center gap-3">
          <SwatchDot color="#c5221f" size="sm" />
          <SwatchDot color="#1e6f3d" />
          <SwatchDot color="#d97706" size="lg" />
          <SwatchDot empty />
          <SwatchDot color="#1e6f3d" ring />
        </div>
      </Specimen>
    </Specimens>
  );
}

function RulesPanelDemo() {
  return (
    <Specimens>
      <Specimen label="Rules: chevron rows, hint, disabled, danger, nested folders">
        <MenuPanel label="Rules" style={{ width: 300 }}>
          <PickerRow icon={<IconFolderInput {...ic} />} chevron>Move from Rajesh Pillai</PickerRow>
          <PickerRow icon={<IconMailOpen {...ic} />}>Mark read from Rajesh Pillai</PickerRow>
          <PickerRow icon={<IconFilter {...ic} />} disabled hint="The sender is already in this rule">Cardamom suppliers</PickerRow>
          <PickerRow icon={<IconBan {...ic} />} danger>Block 1 sender</PickerRow>
          <Separator className="my-1" />
          <PickerStaticRow icon={<IconFolder {...ic} />}>Suppliers</PickerStaticRow>
          <PickerRow icon={<IconFolder {...ic} />} depth={1}>Malabar Estates</PickerRow>
          <PickerRow icon={<IconFolder {...ic} />} depth={1} data-highlighted="">Wayanad Pepper Co</PickerRow>
        </MenuPanel>
      </Specimen>
    </Specimens>
  );
}

function MoveListDemo() {
  return (
    <Specimens>
      <Specimen label="Folder list in a dialog: listbox, filter, groups, current folder disabled">
        <Pane style={{ width: 300, padding: 8 }}>
          <div className="xs-pick-sticky pb-1">
            <SearchField size="sm" placeholder="Find a folder" aria-label="Find a folder" />
          </div>
          <OptionList label="Move to">
            <OptionGroup label="Recent">
              <OptionRow icon={<IconFolder {...ic} />}>Suppliers / Malabar Estates</OptionRow>
              <OptionSeparator />
            </OptionGroup>
            <OptionRow icon={<IconInbox {...ic} />} disabled title="Already in Inbox">Inbox</OptionRow>
            <OptionRow icon={<IconSend {...ic} />}>Sent</OptionRow>
            <OptionRow icon={<IconArchive {...ic} />}>Archive</OptionRow>
            <div className="ps-4">
              <OptionRow icon={<IconFolder {...ic} />}>GST 2026</OptionRow>
            </div>
            <OptionGroup label="accounts@kovalamspice.example">
              <OptionRow icon={<IconFolder {...ic} />}>Payroll</OptionRow>
            </OptionGroup>
          </OptionList>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function LabelPickerDemo() {
  return (
    <Specimens>
      <Specimen label="Trigger: no label, required and missing, a label in its colour">
        <div className="flex flex-wrap items-center gap-2">
          <PickerTrigger icon={<LabelIcon {...ic} />}>No label</PickerTrigger>
          <PickerTrigger icon={<LabelIcon {...ic} />} invalid>Pick a label</PickerTrigger>
          <PickerTrigger icon={<LabelIcon {...ic} />} swatch="#d97706" swatchText="#000000">Confidential</PickerTrigger>
          <PickerTrigger icon={<LabelIcon {...ic} />} swatch="#1e6f3d" swatchText="#ffffff">Internal</PickerTrigger>
        </div>
      </Specimen>
      <Specimen label="Label picker open (radio group)">
        <PopoverPanel aria-label="Classification label" className="p-1">
          <Text as="p" size="xs" tone="muted" className="px-2 py-1">Your organisation asks for a label on every message.</Text>
          <div role="radiogroup" aria-label="Classification label">
            {[
              { id: "public", name: "Public", color: "#1e6f3d", description: "Anyone may read it." },
              { id: "internal", name: "Internal", color: "#5b3fd1", description: "Kovalam Spice staff and partners." },
              { id: "confidential", name: "Confidential", color: "#d97706", description: "Named people only; never forwarded outside." },
            ].map((option) => (
              <div key={option.id} role="radio" aria-checked={option.id === "internal"} tabIndex={option.id === "internal" ? 0 : -1} className="xs-option" data-wrap="">
                <SwatchDot color={option.color} />
                <span className="xs-option-text">
                  <Text weight="medium">{option.name}</Text>
                  <span className="xs-option-hint">{option.description}</span>
                </span>
              </div>
            ))}
          </div>
        </PopoverPanel>
      </Specimen>
    </Specimens>
  );
}

function ResultsDemo() {
  return (
    <Specimens>
      <Specimen label="Results from elsewhere: group title, entries, open entry, compact with score, loading, the list's bar" wide>
        <div style={{ width: 420 }}>
          <ResultsBlock>
            <div className="flex items-center">
              <ResultsTitle className="flex-1 px-3" aria-pressed={false} count={2}>CRM</ResultsTitle>
            </div>
            <ResultRow current>
              <ResultTitle>Malabar Estates: cardamom contract</ResultTitle>
              <Text size="xs" tone="muted">Renewal due on 15 December, 500 kg at ₹2,480 per kg.</Text>
            </ResultRow>
            <ResultRow>
              <ResultTitle>Sea Breeze Resort Kitchen</ResultTitle>
              <Text size="xs" tone="muted">Last order 10:42 IST, 25 kg cardamom.</Text>
            </ResultRow>
            <ResultRow compact>
              <span className="flex w-full min-w-0 items-center gap-2">
                <ScoreBars score={0.8} label="4 of 5" />
                <ResultTitle className="min-w-0 flex-1 truncate">GST invoice KST/24-25/0187</ResultTitle>
                <Text size="xs" tone="muted" numeric>Mon</Text>
              </span>
            </ResultRow>
            <div className="flex items-center gap-1.5 px-3 py-1.5">
              <Spinner size="sm" />
              <Text size="xs" tone="muted">Searching for more results…</Text>
            </div>
            <div className="flex flex-col gap-1.5 px-3 py-2" aria-hidden="true">
              <Skeleton style={{ width: "60%" }} />
              <Skeleton style={{ width: "80%" }} />
            </div>
          </ResultsBlock>
          <ResultsBar className="flex items-stretch">
            <ResultsTitle aria-pressed={false}>Messages</ResultsTitle>
            <span className="flex flex-1 items-center justify-end px-3">
              <IconGrip className="xs-ic" data-size="xs" aria-hidden="true" />
            </span>
          </ResultsBar>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "tag-picker", title: "PickerRow, SwatchDot (tag picker)", group: "Overlays", description: "Menu rows with a colour dot in the user's tag colour, a tick or dash at the end, a filter, New tag; touch rows; a ring dot.", variants: 9, Demo: TagPickerDemo },
  { id: "rules-panel", title: "PickerRow (rules panel)", group: "Overlays", description: "Rows that lead on (chevron), a hint, disabled, danger; a folder that only groups; nested rows.", variants: 6, Demo: RulesPanelDemo },
  { id: "option-list", title: "OptionList (folder list in a dialog)", group: "Inputs", description: "A listbox in place: arrows, Home, End and type-ahead; groups, separators, the current folder disabled.", variants: 4, Demo: MoveListDemo },
  { id: "picker-trigger", title: "PickerTrigger (classification label)", group: "Inputs", description: "The chip that shows the choice in its own colour, a dashed chip for none, red and pulsing when required; the open radio group.", variants: 5, Demo: LabelPickerDemo },
  { id: "results-block", title: "ResultsBlock, ScoreBars", group: "Data", description: "Results from elsewhere above a search: group title toggle with count, entries, the open entry, compact rows with a score, loading, the list's bar.", variants: 6, Demo: ResultsDemo, wide: true },
];
