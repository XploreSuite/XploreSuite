// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: app layout parts (styles/mail-app.css): pane surfaces and edges, the floating
// action button, the bar button, the skip link and the native select.
"use client";

import * as React from "react";
import { ChevronUp, Folder as IconFolder, PenSquare, X } from "@/components/icons";
import { AppSurface, BarButton, Fab, SkipLink } from "../../app-surface";
import { Banner } from "../../banner";
import { IconButton } from "../../icon-button";
import { NativeSelect } from "../../native-select";
import { Spinner } from "../../spinner";
import { Text } from "../../text";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

function Surfaces() {
  return (
    <Specimens>
      <Specimen label="Columns: ground, rail, list (end edge), reader, side panel" wide>
        <AppSurface surface="bg" style={{ display: "flex", height: 160, width: 620 }}>
          <AppSurface surface="rail" edge="end" style={{ width: 56 }} />
          <AppSurface surface="surface" edge="end" style={{ width: 200, padding: 12 }}>
            <Text size="sm" weight="semibold">Inbox</Text>
          </AppSurface>
          <AppSurface surface="surface" style={{ flex: 1, padding: 12 }}>
            <Text size="sm">Quote: 500 kg green cardamom</Text>
          </AppSurface>
          <AppSurface surface="surface2" edge="start" style={{ width: 140, padding: 12 }}>
            <Text size="xs" tone="muted">Contact</Text>
          </AppSurface>
        </AppSurface>
      </Specimen>
      <Specimen label="Viewer: the media preview's opaque dark ground, its bar on surface, a moved image">
        <AppSurface surface="viewer" style={{ display: "flex", flexDirection: "column", width: 320, height: 180 }}>
          <AppSurface surface="surface" edge="bottom" style={{ padding: "8px 12px" }}>
            <h3 className="xs-heading truncate" data-level="5">Cardamom lot 14.jpg</h3>
          </AppSurface>
          <div style={{ flex: 1, display: "grid", placeItems: "center", gap: 8 }}>
            <div className="xs-viewer-stage" data-animate="" style={{ width: 96, height: 64, background: "var(--xs-c-surface2)", transform: "scale(1.1)" }} />
            <Spinner size="sm" tone="current" label="Loading" />
          </div>
        </AppSurface>
      </Specimen>
      <Specimen label="Strip under a list header (surface2, bottom edge)">
        <AppSurface surface="surface2" edge="bottom" style={{ width: 320, padding: "6px 16px" }}>
          <Text as="div" size="xs" tone="muted">12 results in Inbox</Text>
        </AppSurface>
      </Specimen>
      <Specimen label="Bars: rate limit, reconnecting">
        <div style={{ width: 420 }}>
          <Banner variant="warning" title="Too many requests">Trying again in 12 s.</Banner>
          <Banner variant="danger" icon={<Spinner size="sm" tone="current" />}>Reconnecting…</Banner>
        </div>
      </Specimen>
    </Specimens>
  );
}

function BarButtons() {
  return (
    <Specimens>
      <Specimen label="Continue draft (sel strip, lg, its own discard)">
        <AppSurface surface="sel" edge="bottom" style={{ display: "flex", alignItems: "center", width: 420 }}>
          <BarButton size="lg">
            <PenSquare className="xs-ic" data-size="sm" data-tone="primary" />
            <span style={{ flex: 1, minWidth: 0 }}>
              <Text size="sm" weight="medium" tone="primary">Continue draft</Text>
              <Text size="xs" tone="muted" style={{ marginInlineStart: 8 }}>Order: 25 kg cardamom</Text>
            </span>
          </BarButton>
          <IconButton label="Discard draft" tone="muted" style={{ marginInlineEnd: 8 }}>
            <X className="xs-ic" data-size="sm" />
          </IconButton>
        </AppSurface>
      </Specimen>
      <Specimen label="Show message (muted)">
        <AppSurface surface="surface" edge="bottom" style={{ display: "flex", width: 420 }}>
          <BarButton tone="muted" aria-expanded={false}>
            <ChevronUp className="xs-ic" data-size="sm" />
            <span>Show message</span>
            <Text truncate>GST invoice KST/24-25/0187</Text>
          </BarButton>
        </AppSurface>
      </Specimen>
    </Specimens>
  );
}

function FabBox({ children }: { children: React.ReactNode }) {
  return <AppSurface surface="surface" edge={["top", "bottom", "start", "end"]} style={{ position: "relative", width: 220, height: 110 }}>{children}</AppSurface>;
}

function Fabs() {
  const icon = <PenSquare className="xs-ic" />;
  return (
    <Specimens>
      <Specimen label="Extended (desktop)"><FabBox><Fab icon={icon} label="Compose" aria-label="Compose" /></FabBox></Specimen>
      <Specimen label="Folded while the list scrolls"><FabBox><Fab icon={icon} label="Compose" folded aria-label="Compose" /></FabBox></Specimen>
      <Specimen label="Round, lg (phone)"><FabBox><Fab icon={icon} size="lg" aria-label="Compose" /></FabBox></Specimen>
      <Specimen label="Extended, lg"><FabBox><Fab icon={icon} size="lg" label="Compose" aria-label="Compose" /></FabBox></Specimen>
    </Specimens>
  );
}

function Misc() {
  return (
    <Specimens>
      <Specimen label="Skip link (focused: Tab into this cell)">
        <div style={{ position: "relative", height: 48, width: 260, transform: "translateZ(0)" }}>
          <SkipLink href="#gallery-skip-target">Skip to the message list</SkipLink>
          <span id="gallery-skip-target" />
        </div>
      </Specimen>
      <Specimen label="Native select (sm), a folder list">
        <div style={{ width: 240 }}>
          <NativeSelect size="sm" aria-label="Search in" defaultValue="inbox">
            <option value="">All folders except spam and trash</option>
            <option value="inbox">Inbox</option>
            <optgroup label="Accounts (shared)">
              <option value="gst">{"   "}GST filings</option>
            </optgroup>
          </NativeSelect>
        </div>
      </Specimen>
      <Specimen label="Native select, disabled">
        <div style={{ width: 240 }}>
          <NativeSelect aria-label="Folder" disabled defaultValue="a">
            <option value="a">Orders</option>
          </NativeSelect>
        </div>
      </Specimen>
      <Specimen label="Icon in a surface">
        <AppSurface surface="surface2" style={{ padding: 12 }}><IconFolder className="xs-ic" data-tone="muted" /></AppSurface>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "app-surface", title: "App surfaces", group: "App shell", description: "Pane grounds and hairline edges (the mock's .list, .read, .side), app bars in the flow; the media viewer's dark ground.", variants: 10, Demo: Surfaces, wide: true },
  { id: "bar-button", title: "Bar button", group: "App shell", description: "A whole strip as one button, with its own actions beside it.", variants: 2, Demo: BarButtons },
  { id: "fab", title: "Floating action button", group: "App shell", description: "Primary, over a list's end corner; folds to its icon while the list scrolls.", variants: 4, Demo: Fabs },
  { id: "app-layout-misc", title: "Skip link and native select", group: "App shell", description: "The skip link past an app's navigation; the platform select drawn as the library field.", variants: 4, Demo: Misc },
];
