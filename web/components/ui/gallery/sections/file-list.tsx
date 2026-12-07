// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Gallery sections: the parts of a file list (../../file-list.tsx): rows under sortable column titles
// (one selected, one a drop target, one with the keyboard on it, one cut), folder and file tiles,
// the select box, tile buttons, the drop overlay and the drag-select marquee.

import { useState } from "react";
import { File, FileText, Folder, FolderOpen, Image as ImageIcon, MoreVertical, Upload } from "@/components/icons";
import { ColumnSortButton, DropOverlay, FileItem, FileItemThumb, ItemCheck, Marquee, TileButton } from "../../file-list";
import { IconButton } from "../../icon-button";
import { ListBar } from "../../list-bar";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const COLS = { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) 7rem auto", alignItems: "center", columnGap: 12, paddingInline: 16 } as const;

const ROWS = [
  { name: "Invoices", folder: true, date: "3 Dec", size: "—", selected: true },
  { name: "Photos", folder: true, date: "28 Nov", size: "—", drop: true },
  { name: "report.pdf", folder: false, date: "1 Dec", size: "2.4 MB", focused: true },
  { name: "notes.txt", folder: false, date: "30 Nov", size: "1 KB", cut: true },
];

function FileRowsDemo() {
  const [sort, setSort] = useState<{ key: "name" | "date"; dir: "asc" | "desc" }>({ key: "name", dir: "asc" });
  const [ticked, setTicked] = useState<Set<string>>(new Set(["Invoices"]));
  const toggle = (name: string) => setTicked((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const sortBy = (key: "name" | "date") => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }));
  return (
    <Specimens>
      <Specimen label="Rows: selected, a drop target, the keyboard's place, cut; sortable column titles" wide>
        <Pane ground="surface" style={{ padding: 0 }}>
          <Text as="div" size="md" role="grid" aria-label="Files" aria-multiselectable>
            <ListBar tone="head" role="row" style={{ ...COLS, height: 36 }}>
              <div role="columnheader" style={{ display: "flex" }}>
                <ItemCheck checked={ticked.size === ROWS.length} label="Select all" onToggle={() => setTicked(new Set(ticked.size === ROWS.length ? [] : ROWS.map((r) => r.name)))} />
              </div>
              <div role="columnheader" aria-sort={sort.key === "name" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                <ColumnSortButton label="Name" active={sort.key === "name"} direction={sort.dir} onClick={() => sortBy("name")} />
              </div>
              <div role="columnheader" aria-sort={sort.key === "date" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                <ColumnSortButton label="Modified" active={sort.key === "date"} direction={sort.dir} onClick={() => sortBy("date")} />
              </div>
              <div role="columnheader" style={{ width: 34 }} />
            </ListBar>
            {ROWS.map((r) => (
              <FileItem
                key={r.name}
                kind="row"
                role="row"
                aria-selected={ticked.has(r.name)}
                dropTarget={r.drop}
                focused={r.focused}
                cut={r.cut}
                tabIndex={r.focused ? 0 : -1}
                style={{ ...COLS, height: 40 }}
              >
                <div role="gridcell" style={{ display: "flex" }}>
                  <ItemCheck checked={ticked.has(r.name)} label={`Select ${r.name}`} onToggle={() => toggle(r.name)} />
                </div>
                <div role="gridcell" style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  {r.folder ? <Folder className="xs-ic" data-tone="primary" /> : <FileText className="xs-ic" data-tone="muted" />}
                  <Text truncate weight={r.folder ? "medium" : undefined}>{r.name}</Text>
                </div>
                <Text as="div" tone="muted" numeric role="gridcell">{r.date}</Text>
                <div role="gridcell">
                  <IconButton label={`More actions for ${r.name}`} tone="muted"><MoreVertical /></IconButton>
                </div>
              </FileItem>
            ))}
          </Text>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function FileTilesDemo() {
  return (
    <Specimens>
      <Specimen label="Folder tiles: plain, selected, a drop target, the keyboard's place" wide>
        <div role="row" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
          {[{}, { sel: true }, { drop: true }, { focused: true }].map((s, i) => (
            <FileItem
              key={i}
              kind="folder"
              role="gridcell"
              aria-selected={!!("sel" in s && s.sel)}
              dropTarget={"drop" in s && s.drop}
              focused={"focused" in s && s.focused}
              style={{ display: "flex", alignItems: "center", gap: 10, height: 44, paddingInline: "12px 4px" }}
            >
              <Folder className="xs-ic" data-tone="primary" />
              <Text size="md" weight="medium" truncate style={{ flex: 1 }}>Folder {i + 1}</Text>
            </FileItem>
          ))}
        </div>
      </Specimen>
      <Specimen label="File tiles with their preview area: plain, selected, cut" wide>
        <div role="row" style={{ display: "grid", gridTemplateColumns: "repeat(3, 9.5rem)", gap: 12 }}>
          {[{ name: "beach.jpg" }, { name: "plan.pdf", sel: true }, { name: "draft.txt", cut: true }].map((f) => (
            <FileItem
              key={f.name}
              kind="tile"
              role="gridcell"
              aria-selected={!!f.sel}
              cut={f.cut}
              style={{ position: "relative", display: "flex", flexDirection: "column", overflow: "hidden" }}
            >
              <FileItemThumb style={{ aspectRatio: "4 / 3", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <ImageIcon className="xs-ic" data-tone="muted" />
              </FileItemThumb>
              <span style={{ position: "absolute", top: 8, insetInlineStart: 8 }}>
                <ItemCheck checked={!!f.sel} label={`Select ${f.name}`} onToggle={() => {}} />
              </span>
              <div style={{ padding: "6px 10px" }}>
                <Text as="div" size="md" truncate>{f.name}</Text>
                <Text as="div" size="xs" tone="muted">1.2 MB · 2 Dec</Text>
              </div>
            </FileItem>
          ))}
        </div>
      </Specimen>
    </Specimens>
  );
}

function FileListExtrasDemo() {
  return (
    <Specimens>
      <Specimen label="Tile buttons: an account, a folder shared with you, a file shared with you" wide>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
          <TileButton style={{ display: "flex", alignItems: "center", gap: 12, padding: 12, minWidth: 0 }}>
            <FolderOpen className="xs-ic" data-size="lg" data-tone="primary" />
            <span style={{ minWidth: 0 }}>
              <Text size="md" weight="medium" truncate className="block">Kovalam Spice</Text>
              <Text size="xs" tone="muted" truncate className="block">team@example.org</Text>
            </span>
          </TileButton>
          <TileButton style={{ display: "flex", alignItems: "center", gap: 10, height: 48, paddingInline: 12, minWidth: 0 }}>
            <FolderOpen className="xs-ic" data-size="lg" data-tone="muted" />
            <span style={{ minWidth: 0 }}>
              <Text size="md" weight="medium" truncate className="block">Budgets</Text>
              <Text size="xs" tone="muted" truncate className="block">Asha Menon</Text>
            </span>
          </TileButton>
          <TileButton style={{ display: "flex", alignItems: "center", gap: 10, height: 48, paddingInline: 12, minWidth: 0 }}>
            <File className="xs-ic" data-size="lg" data-tone="primary" />
            <span style={{ minWidth: 0 }}>
              <Text size="md" weight="medium" truncate className="block">Shared files</Text>
              <Text size="xs" tone="muted" truncate className="block">Ravi Pillai</Text>
            </span>
          </TileButton>
        </div>
      </Specimen>
      <Specimen label="Drop overlay over a list, and a drag-select marquee" wide>
        <Pane ground="surface" style={{ position: "relative", height: 180, padding: 0 }}>
          <Marquee style={{ position: "absolute", left: 24, top: 20, width: 140, height: 60 }} />
          <DropOverlay icon={<Upload aria-hidden="true" />} style={{ position: "absolute", inset: 8, insetInlineStart: 200, display: "flex", alignItems: "center", justifyContent: "center" }}>
            Drop to upload to Invoices
          </DropOverlay>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "file-rows",
    title: "File list rows",
    group: "Data",
    description: "FileItem kind=\"row\" under a ListBar tone=\"head\" with ColumnSortButton titles and ItemCheck select boxes; selected (aria-selected), drop target, keyboard place (focused) and cut.",
    variants: 5,
    Demo: FileRowsDemo,
    wide: true,
  },
  {
    id: "file-tiles",
    title: "File tiles",
    group: "Data",
    description: "FileItem kind=\"folder\" and kind=\"tile\" (with FileItemThumb): plain, selected, drop target, keyboard place, cut.",
    variants: 7,
    Demo: FileTilesDemo,
    wide: true,
  },
  {
    id: "file-list-extras",
    title: "Tile buttons, drop overlay, marquee",
    group: "Data",
    description: "TileButton (a bordered card that is one button), DropOverlay (files dragged over a list), Marquee (drag-select).",
    variants: 3,
    Demo: FileListExtrasDemo,
    wide: true,
  },
];
