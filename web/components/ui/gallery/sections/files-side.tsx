// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Gallery sections: a composed breadcrumb trail (BreadcrumbButton with the level on screen and a crumb
// that takes a drop, BreadcrumbMoreButton, BreadcrumbSeparator) and FileDropTarget (the drop zone's
// look for a screen that runs its own drag: a region during a drag, a choice button, unavailable).

import { useState } from "react";
import { FolderInput, Paperclip, Upload } from "@/components/icons";
import { BreadcrumbButton, BreadcrumbMoreButton, BreadcrumbSeparator } from "../../breadcrumb";
import { FileDropTarget } from "../../file-drop";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

function Trail({ drop }: { drop?: boolean }) {
  return (
    <nav aria-label="Folder">
      <ol style={{ display: "flex", alignItems: "center", minWidth: 0, margin: 0, padding: 0, listStyle: "none" }}>
        <li style={{ display: "flex", alignItems: "center" }}>
          <BreadcrumbButton>My files</BreadcrumbButton>
        </li>
        <li style={{ display: "flex", alignItems: "center" }}>
          <BreadcrumbSeparator />
          <BreadcrumbMoreButton aria-label="Show path" aria-haspopup="menu" />
        </li>
        <li style={{ display: "flex", alignItems: "center" }}>
          <BreadcrumbSeparator />
          <BreadcrumbButton drop={drop ? "ok" : null}>Kovalam Spice</BreadcrumbButton>
        </li>
        <li style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
          <BreadcrumbSeparator />
          <BreadcrumbButton current>Invoices 2026-27</BreadcrumbButton>
        </li>
      </ol>
    </nav>
  );
}

function CrumbPartsDemo() {
  return (
    <Specimens>
      <Specimen label="A trail the screen lays out: root, the hidden levels behind …, the level on screen (bold)">
        <Pane style={{ width: 420, padding: 12 }}>
          <Trail />
        </Pane>
      </Specimen>
      <Specimen label="Files dragged over a parent crumb (drop=ok)">
        <Pane style={{ width: 420, padding: 12 }}>
          <Trail drop />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function DropTargetDemo() {
  const [over, setOver] = useState<string | null>("upload");
  return (
    <Specimens>
      <Specimen label="During a drag: regions, the one under the pointer filled (dragging); one unavailable">
        <Pane style={{ width: 640, padding: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16 }}>
            {[
              { id: "attach", icon: Paperclip, label: "Attach to the message" },
              { id: "upload", icon: Upload, label: "Upload to Invoices" },
              { id: "import", icon: FolderInput, label: "Import into Inbox", note: "Needs a connection", disabled: true },
            ].map((z) => (
              <FileDropTarget
                key={z.id}
                role="group"
                aria-label={z.label}
                dragging={over === z.id}
                disabled={z.disabled}
                onMouseEnter={() => !z.disabled && setOver(z.id)}
              >
                <z.icon className="xs-ic" aria-hidden="true" />
                <strong>{z.label}</strong>
                {z.note ? <span className="xs-filedrop-hint">{z.note}</span> : null}
              </FileDropTarget>
            ))}
          </div>
        </Pane>
      </Specimen>
      <Specimen label="After a drop: the same zones as choice buttons">
        <Pane style={{ width: 420, padding: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 16 }}>
            <FileDropTarget as="button">
              <Upload className="xs-ic" aria-hidden="true" />
              <strong>Upload to Invoices</strong>
            </FileDropTarget>
            <FileDropTarget as="button" disabled>
              <FolderInput className="xs-ic" aria-hidden="true" />
              <strong>Import into Inbox</strong>
              <span className="xs-filedrop-hint">Needs a connection</span>
            </FileDropTarget>
          </div>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "breadcrumb-parts",
    title: "Breadcrumb parts",
    group: "Navigation",
    description: "A trail the screen composes (Files): BreadcrumbButton (current, drop=\"ok\"), BreadcrumbMoreButton for the hidden levels, BreadcrumbSeparator.",
    variants: 2,
    Demo: CrumbPartsDemo,
  },
  {
    id: "file-drop-target",
    title: "File drop target",
    group: "Inputs",
    description: "FileDropTarget: the .xs-filedrop look for a screen that runs its own drag; a region (dragging, disabled) or a choice button.",
    variants: 4,
    Demo: DropTargetDemo,
  },
];
