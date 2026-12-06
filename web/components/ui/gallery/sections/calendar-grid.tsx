// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: the calendar's grids (calendar lane C1): event tiles in every fill, the reply marker, the
// colour dots, a task on its due day, dates, the grids' small buttons and an agenda row.
"use client";

import * as React from "react";
import { ChevronDown, FoldVertical } from "@/components/icons";
import { AgendaRow, DayNumber, EventDot, EventReplyMarker, EventTile, type EventTileFill, GridButton, GridTaskCheck, GridTaskChip, GridTaskOpen } from "../../calendar-grid";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const GREEN = "#0b8043";
const BLUE = "#2563eb";
const tile: React.CSSProperties = { display: "block", width: 180, height: 44, padding: "2px 6px", textAlign: "start" };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" };

function EventTilesDemo() {
  const fills: ReadonlyArray<{ fill: EventTileFill; label: string; strike?: boolean }> = [
    { fill: "solid", label: "Solid" },
    { fill: "tint", label: "Light colours" },
    { fill: "off", label: "Declined", strike: true },
    { fill: "needs-action", label: "Not answered" },
    { fill: "tentative", label: "Maybe" },
  ];
  return (
    <Specimens>
      <Specimen label="Fills (EventTile shape block): solid, light, declined, not answered, maybe" wide>
        <Pane ground="surface" style={row}>
          {fills.map((f) => (
            <EventTile key={f.fill} shape="block" fill={f.fill} color={GREEN} onColor="#ffffff" separated style={tile} aria-label={f.label}>
              <span className="xs-ev-title" style={f.strike ? { textDecoration: "line-through" } : undefined}>{f.label}</span>
              <span className="xs-ev-small" style={{ display: "block" }}>09:00 – 10:00</span>
            </EventTile>
          ))}
        </Pane>
      </Specimen>
      <Specimen label="Selected, cut at the visible hours, being dragged">
        <Pane ground="surface" style={row}>
          <EventTile shape="block" fill="solid" color={BLUE} onColor="#ffffff" selected style={tile} aria-label="Selected"><span className="xs-ev-title">Selected</span></EventTile>
          <EventTile shape="block" fill="solid" color={BLUE} onColor="#ffffff" cutStart cutEnd style={tile} aria-label="Cut"><span className="xs-ev-title">Night train</span></EventTile>
          <EventTile shape="block" fill="solid" color={BLUE} onColor="#ffffff" dragging style={tile} aria-label="Dragged"><span className="xs-ev-title">Dragged</span></EventTile>
        </Pane>
      </Specimen>
      <Specimen label="Month: a bar over days, coloured text, a dot and text, the reply marker">
        <Pane ground="surface" style={{ display: "grid", gap: 4, width: 260 }}>
          <EventTile shape="span" fill="solid" color={GREEN} onColor="#ffffff" cutEnd style={{ padding: "2px 6px", textAlign: "start" }} aria-label="Trip"><span className="xs-ev-title">Kochi trip</span></EventTile>
          <EventTile shape="span" fill="text" color={GREEN} style={{ padding: "2px 6px", textAlign: "start" }} aria-label="Text"><span className="xs-ev-meta">09:30 </span><span className="xs-ev-title">Standup</span></EventTile>
          <EventTile shape="span" fill="dot" color={GREEN} style={{ padding: "2px 6px", textAlign: "start", display: "flex", alignItems: "center", gap: 4 }} aria-label="Dot"><EventDot /><span className="xs-ev-title">Review</span></EventTile>
          <span style={{ position: "relative", display: "block" }}>
            <EventTile shape="span" fill="needs-action" color={GREEN} style={{ padding: "2px 6px", textAlign: "start", width: "100%" }} aria-label="Invite"><span className="xs-ev-title">Planning</span></EventTile>
            <EventReplyMarker color={GREEN} onColor="#ffffff" aria-label="Reply to invitation" style={{ position: "absolute", insetInlineEnd: 2, top: 2, height: 16, padding: "0 4px" }}>Reply</EventReplyMarker>
          </span>
        </Pane>
      </Specimen>
      <Specimen label="Dots: filled, ring, dashed, more, dimmed">
        <Pane ground="surface" style={row}>
          <EventDot color={GREEN} size="xs" /><EventDot color={GREEN} kind="ring" size="xs" /><EventDot color={GREEN} kind="dashed" size="xs" />
          <EventDot kind="more" size="xs" /><EventDot color={GREEN} size="xs" dim />
          <EventDot color={BLUE} size="md" /><EventDot color={BLUE} kind="ring" size="md" /><EventDot color={BLUE} kind="dashed" size="md" />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function GridPartsDemo() {
  return (
    <Specimens>
      <Specimen label="A task on its due day: open and done; compact and touch">
        <Pane ground="surface" style={{ display: "grid", gap: 4, width: 220 }}>
          {([false, true] as const).map((done) => (
            <GridTaskChip key={String(done)} color={BLUE} style={{ display: "flex", alignItems: "center", height: 20, paddingInlineStart: 3 }}>
              <GridTaskCheck done={done} label={done ? "Mark incomplete" : "Mark complete"} style={{ width: 24, height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }} />
              <GridTaskOpen done={done} style={{ flex: 1, textDecoration: done ? "line-through" : undefined }}>Renew the domain</GridTaskOpen>
            </GridTaskChip>
          ))}
          <GridTaskChip color={BLUE} size="touch" style={{ display: "flex", alignItems: "center", minHeight: 44, paddingInlineStart: 3 }}>
            <GridTaskCheck done={false} label="Mark complete" style={{ width: 44, alignSelf: "stretch", display: "flex", alignItems: "center", justifyContent: "center" }} />
            <GridTaskOpen style={{ flex: 1, alignSelf: "stretch" }}>File the GST return</GridTaskOpen>
          </GridTaskChip>
        </Pane>
      </Specimen>
      <Specimen label="Dates: week (today, picked, plain) and month (today, picked, other month)">
        <Pane ground="surface" style={row}>
          <span className="xs-cal-wday" data-today="">Mon</span>
          <DayNumber as="button" size="xl" today aria-label="Today">7</DayNumber>
          <DayNumber as="button" size="xl" selected aria-label="Picked">8</DayNumber>
          <DayNumber as="button" size="xl" aria-label="Plain">9</DayNumber>
          <DayNumber as="button" size="xs" variant="month" today aria-label="Month today">7</DayNumber>
          <DayNumber as="button" size="xs" variant="month" selected hover aria-label="Month picked">8</DayNumber>
          <DayNumber as="button" size="xs" variant="month" outside hover aria-label="Other month">30</DayNumber>
        </Pane>
      </Specimen>
      <Specimen label="The grids' small buttons: days switch (on), +3, all hours, hidden events, +2 more">
        <Pane ground="surface" style={row}>
          <GridButton variant="toggle" aria-pressed style={{ padding: "0 4px" }}>7</GridButton>
          <GridButton variant="quiet" style={{ display: "flex", alignItems: "center", gap: 2, padding: "2px 4px" }}>+3 ▼</GridButton>
          <GridButton variant="quiet" aria-label="All hours" style={{ display: "flex", padding: 4 }}><FoldVertical style={{ width: 14, height: 14 }} /></GridButton>
          <GridButton variant="pill" style={{ display: "flex", alignItems: "center", gap: 2, padding: "2px 6px" }}><ChevronDown style={{ width: 12, height: 12 }} />2</GridButton>
          <GridButton variant="more" style={{ padding: "0 6px", height: 24 }}>+2 more</GridButton>
        </Pane>
      </Specimen>
      <Specimen label="An agenda row" wide>
        <Pane ground="surface" style={{ width: 420 }}>
          <AgendaRow style={{ display: "flex", alignItems: "flex-start", gap: 12, width: "100%", padding: "6px 8px", textAlign: "start" }}>
            <Text size="md" tone="muted" numeric style={{ width: 112 }}>09:00 – 10:00</Text>
            <EventDot color={GREEN} size="md" style={{ marginTop: 5.5 }} />
            <Text size="md" weight="medium">Standup</Text>
          </AgendaRow>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "calendar-events",
    title: "Calendar events",
    group: "Data",
    description: "EventTile in each fill (the event's colour as --xs-ev), selected, cut and dragged; the month's bar, text and dot styles; EventReplyMarker; EventDot.",
    variants: 16,
    Demo: EventTilesDemo,
    wide: true,
  },
  {
    id: "calendar-grid-parts",
    title: "Calendar grid parts",
    group: "Data",
    description: "GridTaskChip with GridTaskCheck and GridTaskOpen; DayNumber in the week and month; GridButton variants; AgendaRow.",
    variants: 15,
    Demo: GridPartsDemo,
    wide: true,
  },
];
