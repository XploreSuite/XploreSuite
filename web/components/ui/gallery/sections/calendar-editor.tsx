// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: the event editor's parts (calendar lane C2): who is free when (Availability), the
// compact chip (the "optional" toggle on an attendee's chip), and a calendar colour as a bar.
"use client";

import * as React from "react";
import {
  AvailabilityBlock,
  AvailabilityDot,
  AvailabilityGrid,
  AvailabilityHour,
  AvailabilityKey,
  AvailabilityNames,
  AvailabilityRow,
  AvailabilitySlot,
  AvailabilitySlotHandle,
  AvailabilityTick,
} from "../../availability";
import { Chip } from "../../chip";
import { SwatchDot } from "../../swatch-dot";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const at = (h: number) => `${((h - 8) / HOURS.length) * 100}%`;
const span = (from: number, to: number): React.CSSProperties => ({ insetInlineStart: at(from), width: `${((to - from) / HOURS.length) * 100}%` });

type Stretch = [number, number];
const PEOPLE: { name: string; busy: Stretch[]; tentative: Stretch[]; dim?: boolean }[] = [
  { name: "You", busy: [[9, 10]], tentative: [] },
  { name: "Anjali Menon", busy: [[13, 14.5]], tentative: [[10.5, 11]] },
  { name: "Ravi (optional)", busy: [[15, 16]], tentative: [], dim: true },
];

function AvailabilityDemo() {
  return (
    <Specimens>
      <Specimen label="Attendee states: free, busy, tentative, unknown; an optional attendee's busy is faint">
        <Text as="ul" size="xs" className="flex flex-col gap-1">
          {(["free", "busy", "tentative", "unknown"] as const).map((status) => (
            <li key={status} className="flex items-center gap-2">
              <AvailabilityDot status={status} />
              {status}
              <AvailabilityDot status={status} soft className="ms-3" />
              optional
            </li>
          ))}
        </Text>
      </Specimen>
      <Specimen label="Scheduling grid: hours, busy, tentative, everyone free, outside hours, not checked, loading, the chosen slot" wide>
        <Pane>
          <AvailabilityGrid>
            <div className="flex min-w-max">
              <AvailabilityNames className="w-36 shrink-0">
                <AvailabilityRow className="h-6" />
                {PEOPLE.map((p) => (
                  <AvailabilityRow key={p.name} dim={p.dim} className="flex h-10 items-center px-2">
                    <Text size="xs" truncate>{p.name}</Text>
                  </AvailabilityRow>
                ))}
                <AvailabilityRow className="flex h-10 items-center px-2"><Text size="xs" tone="muted">Not checked</Text></AvailabilityRow>
                <AvailabilityRow className="flex h-10 items-center px-2"><Text size="xs" tone="muted">Loading</Text></AvailabilityRow>
                <AvailabilityRow last className="flex h-10 items-center px-2"><Text size="xs" weight="medium">Everyone</Text></AvailabilityRow>
              </AvailabilityNames>
              <div className="relative w-[30rem] shrink-0">
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                  <AvailabilityBlock kind="outside" style={span(8, 9)} />
                  <AvailabilityBlock kind="outside" style={span(17, 18)} />
                  {HOURS.map((h) => <AvailabilityTick key={h} style={{ insetInlineStart: at(h) }} />)}
                </div>
                <AvailabilityRow head className="h-6" aria-hidden="true">
                  {HOURS.map((h) => <AvailabilityHour key={h} className="w-12 shrink-0 ps-1">{h}:00</AvailabilityHour>)}
                </AvailabilityRow>
                {PEOPLE.map((p) => (
                  <AvailabilityRow key={p.name} dim={p.dim} className="h-10">
                    {p.busy.map(([a, b]) => <AvailabilityBlock key={a} kind="busy" style={span(a, b)} />)}
                    {p.tentative.map(([a, b]) => <AvailabilityBlock key={a} kind="tentative" style={span(a, b)} />)}
                  </AvailabilityRow>
                ))}
                <AvailabilityRow className="h-10"><AvailabilityBlock kind="unchecked" /></AvailabilityRow>
                <AvailabilityRow className="h-10"><AvailabilityBlock kind="loading" /></AvailabilityRow>
                <AvailabilityRow last className="h-10">
                  <AvailabilityBlock kind="free" style={span(11, 13)} />
                  <AvailabilityBlock kind="busy" style={span(13, 14.5)} />
                </AvailabilityRow>
                <AvailabilitySlot tabIndex={0} aria-label="Event, 11:00 to 12:00" style={span(11, 12)}>
                  <AvailabilitySlotHandle />
                </AvailabilitySlot>
              </div>
            </div>
          </AvailabilityGrid>
          <Text as="div" size="xs" tone="muted" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <AvailabilityKey kind="busy">Busy</AvailabilityKey>
            <AvailabilityKey kind="tentative">Tentative</AvailabilityKey>
            <AvailabilityKey kind="free">Everyone free</AvailabilityKey>
            <AvailabilityKey kind="outside">Outside working hours</AvailabilityKey>
            <AvailabilityKey kind="unchecked">Not checked</AvailabilityKey>
          </Text>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function EditorPartsDemo() {
  const [optional, setOptional] = React.useState(true);
  return (
    <Specimens>
      <Specimen label="Chip size sm: off, on (the optional toggle on an attendee)">
        <div className="flex items-center gap-2">
          <Chip size="sm" selected={false}>Optional</Chip>
          <Chip size="sm" selected={optional} onSelectedChange={setOptional}>Optional</Chip>
        </div>
      </Specimen>
      <Specimen label="SwatchDot shape bar: an event's calendar colour along its top edge">
        <Pane>
          <SwatchDot shape="bar" color="#1e6f3d" />
          <Text as="div" size="sm" className="flex items-center gap-2 p-3">
            <SwatchDot size="sm" color="#1e6f3d" />
            Spice board review
          </Text>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "availability", title: "Availability (scheduling grid)", group: "Data", description: "Who is free when: attendee dots, the people-by-hours grid with busy, tentative, everyone free, outside hours, not checked, loading, the chosen slot, the legend.", variants: 9, Demo: AvailabilityDemo, wide: true },
  { id: "event-editor-parts", title: "Chip sm, SwatchDot bar", group: "Inputs", description: "A compact toggle chip inside a recipient chip; a calendar colour as a bar along the editor's top.", variants: 3, Demo: EditorPartsDemo },
];
