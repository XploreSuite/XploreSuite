// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: tabbed panes (PaneTabStrip / PaneTab, the drop zone) and the pane skeleton the
// app draws before it starts (library Skeleton shapes on pane surfaces).
"use client";
import * as React from "react";
import { Calendar as IconCalendar, Folder as IconFolder, Mail as IconMail, MailOpen as IconMailOpen, PenSquare as IconCompose } from "@/components/icons";
import { DropZone, PaneTab, PaneTabStrip } from "../../pane-tabs";
import { Skeleton, SkeletonRows } from "../../skeleton";
import { ListHeader } from "../../list-row";
import { Specimen, Specimens, Pane } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function PaneTabsDemo() {
  const [tabs, setTabs] = React.useState([
    { id: "inbox", label: "Inbox", icon: <IconMail {...ic} />, closeable: false },
    { id: "invoice", label: "Invoice 2214 from Kovalam Spice", icon: <IconMailOpen {...ic} />, closeable: true },
    { id: "gst", label: "GST returns", icon: <IconFolder {...ic} />, closeable: true },
    { id: "reply", label: "Re: Order of ₹1,42,380", icon: <IconCompose {...ic} />, closeable: true },
  ]);
  const [active, setActive] = React.useState("invoice");
  return (
    <Specimens>
      <Specimen label="Focused pane: active tab with the accent edge, closable tabs (close shows on hover)" wide>
        <Pane style={{ padding: 0 }}>
          <PaneTabStrip aria-label="Open tabs, left pane">
            {tabs.map((t) => (
              <PaneTab
                key={t.id}
                label={t.label}
                icon={t.icon}
                selected={t.id === active}
                focused
                onClick={() => setActive(t.id)}
                onClose={t.closeable ? () => setTabs((all) => all.filter((x) => x.id !== t.id)) : undefined}
                closeLabel="Close tab"
              />
            ))}
          </PaneTabStrip>
        </Pane>
      </Specimen>
      <Specimen label="Pane without focus · a tab dragged after Calendar" wide>
        <Pane style={{ padding: 0 }}>
          <PaneTabStrip aria-label="Open tabs, right pane">
            <PaneTab label="Calendar" icon={<IconCalendar {...ic} />} selected drop="after" closeLabel="Close tab" onClose={() => {}} />
            <PaneTab label="Malabar Estates quote" icon={<IconMailOpen {...ic} />} closeLabel="Close tab" onClose={() => {}} />
          </PaneTabStrip>
        </Pane>
      </Specimen>
      <Specimen label="A message dragged over the strip" wide>
        <Pane style={{ padding: 0 }}>
          <PaneTabStrip aria-label="Open tabs, drop target" dropOver>
            <PaneTab label="Inbox" icon={<IconMail {...ic} />} selected focused />
          </PaneTabStrip>
        </Pane>
      </Specimen>
      <Specimen label="Drop zone: where a dragged tab opens (the right half)" wide>
        <Pane style={{ padding: 0, position: "relative", height: 120 }}>
          <DropZone style={{ position: "absolute", insetBlock: 0, insetInlineEnd: 0, width: "50%" }} />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function PaneSkeletonDemo() {
  return (
    <Specimens>
      <Specimen label="Mail before the app starts: tab strip, list header, rows, reader lines" wide>
        <Pane style={{ padding: 0 }}>
          <div className="xs-panetabs" aria-hidden="true">
            {[60, 45, 70].map((w, i) => (
              <span key={i} className="xs-panetab" aria-selected={i === 0 ? "true" : undefined}>
                <Skeleton style={{ width: 16, height: 16 }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <Skeleton style={{ width: `${w}%` }} />
                </span>
              </span>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)" }}>
            <div>
              <ListHeader title="Inbox" count={12} countLabel="12 unread" />
              <SkeletonRows rows={3} label="Loading messages" />
            </div>
            <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }} aria-hidden="true">
              <Skeleton shape="title" />
              <Skeleton shape="avatar" />
              {["100%", "83%", "67%"].map((w) => (
                <Skeleton key={w} style={{ width: w }} />
              ))}
            </div>
          </div>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "pane-tabs",
    title: "Pane tabs",
    group: "Navigation",
    description: "The strip of open things above a pane: active, focused pane, closable, drag marker, drop target, drop zone.",
    variants: 6,
    Demo: PaneTabsDemo,
    wide: true,
  },
  {
    id: "pane-skeleton",
    title: "Pane skeleton",
    group: "Data",
    description: "What a mail pane draws before the app starts: library skeleton shapes on the pane's surfaces.",
    variants: 1,
    Demo: PaneSkeletonDemo,
    wide: true,
  },
];
