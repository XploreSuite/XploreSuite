// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: the text roles beside Text: Code, Mark, DividedList.
"use client";

import * as React from "react";
import { Code } from "../../code";
import { Mark } from "../../mark";
import { DividedList } from "../../divided-list";
import { Text } from "../../text";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

function CodeDemo() {
  return (
    <Specimens>
      <Specimen label="Inline code · mono text">
        <div style={{ display: "grid", gap: 4 }}>
          <Text>Header <Code>X-Spam-Score</Code> is above 5.0</Text>
          <Text>Your code is <Text mono weight="semibold">482 913</Text></Text>
        </div>
      </Specimen>
      <Specimen label="Block">
        <Code block>{"Received: from mx1.malabar-estates.in\nDate: Fri, 4 Dec 2026 10:42:07 +0530\nSubject: Revised rates for the December lot"}</Code>
      </Specimen>
    </Specimens>
  );
}

function MarkDemo() {
  return (
    <Specimens>
      <Specimen label="Search match in a snippet">
        <Text size="sm" tone="muted">Revised rates for the December lot of green <Mark>cardamom</Mark>, freight included.</Text>
      </Specimen>
    </Specimens>
  );
}

function DividedListDemo() {
  return (
    <Specimens>
      <Specimen label="Rows with hairlines">
        <DividedList style={{ width: 280 }}>
          {["invoice-INV-2291.pdf", "rates-december.xlsx", "lot-photos.zip"].map((f) => (
            <li key={f} style={{ padding: "8px 12px" }}><Text size="sm">{f}</Text></li>
          ))}
        </DividedList>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "code", title: "Code", group: "Data", description: "Inline code and a wrapped block of source in the theme's mono font; Text mono for one value.", variants: 3, Demo: CodeDemo },
  { id: "mark", title: "Mark", group: "Data", description: "Highlighted words: a search match inside a snippet.", variants: 1, Demo: MarkDemo },
  { id: "divided-list", title: "DividedList", group: "Data", description: "A plain bordered list of rows with hairlines between them.", variants: 1, Demo: DividedListDemo },
];
