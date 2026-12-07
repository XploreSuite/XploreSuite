// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: the Files dialogs' parts (files lane F2): Tree as a folder picker (selection follows the
// arrow keys; Enter or a double click picks; the folder the items are in can't be picked).
"use client";

import * as React from "react";
import { Folder, HardDrive } from "@/components/icons";
import { Text } from "../../text";
import { Tree, type TreeNode } from "../../tree";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ITEMS: TreeNode[] = [
  {
    id: "root",
    label: "My files",
    icon: <HardDrive className="xs-ic" />,
    children: [
      { id: "docs", label: "Documents", icon: <Folder className="xs-ic" />, children: [{ id: "inv", label: "Invoices", icon: <Folder className="xs-ic" /> }] },
      { id: "pics", label: "Pictures", icon: <Folder className="xs-ic" />, disabled: true },
    ],
  },
];

function TreePickerDemo() {
  const [selected, setSelected] = React.useState("docs");
  const [picked, setPicked] = React.useState<string | null>(null);
  return (
    <Specimens>
      <Specimen label="Tree selectionFollowsFocus onActivate: arrows select, Enter or double click picks; Pictures holds the items (disabled)">
        <Pane>
          <Tree
            label="Folders"
            items={ITEMS}
            defaultExpanded={["root"]}
            selectedId={selected}
            onSelect={setSelected}
            selectionFollowsFocus
            onActivate={setPicked}
          />
          <Text as="p" size="xs" tone="muted">Picked: {picked ?? "none yet"}</Text>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "tree-picker", title: "Tree as a picker", group: "Data", description: "A folder tree in a picker dialog: the selection follows the arrow keys, and Enter or a double click picks.", variants: 1, Demo: TreePickerDemo },
];
