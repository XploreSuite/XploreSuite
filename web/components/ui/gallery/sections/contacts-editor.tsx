// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: the contact editor's parts (contacts lane K2): DividedList bare (the hairlines between a
// long form's sections, no frame).
"use client";

import * as React from "react";
import { DividedList } from "../../divided-list";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

function BareListDemo() {
  return (
    <Specimens>
      <Specimen label="DividedList bare: sections of a form, hairlines between them, no frame">
        <Pane>
          <DividedList as="div" bare>
            {["Name", "Email", "Phone"].map((title) => (
              <section key={title} className="py-3">
                <Text as="h3" size="xs" weight="semibold" tone="muted">{title}</Text>
                <Text as="p" size="sm">Fields for {title.toLowerCase()}</Text>
              </section>
            ))}
          </DividedList>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "contacts-editor-parts", title: "DividedList bare", group: "Data", description: "Hairlines between the sections of a long form, with no frame around them.", variants: 1, Demo: BareListDemo },
];
