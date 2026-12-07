// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: the contact editor's parts (contacts lane K2): DividedList bare (the hairlines between a
// long form's sections, no frame) and PhotoButton (the avatar that picks a new photo).
"use client";

import * as React from "react";
import { Avatar } from "../../avatar";
import { DividedList } from "../../divided-list";
import { PhotoButton } from "../../photo-button";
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

function PhotoButtonDemo() {
  return (
    <Specimens>
      <Specimen label="PhotoButton: hover or Tab to one for the veil; the last is busy (disabled)">
        <div className="flex items-center gap-4">
          <PhotoButton label="Upload photo" veilLabel="Change">
            <Avatar name="Anjali Menon" size="xl" />
          </PhotoButton>
          <PhotoButton label="Upload photo" veilLabel="Change">
            <Avatar name="Ravi Kumar" size="xl" />
          </PhotoButton>
          <PhotoButton label="Upload photo" veilLabel="Change" disabled>
            <Avatar name="Meera Pillai" size="xl" />
          </PhotoButton>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "contacts-editor-parts", title: "DividedList bare", group: "Data", description: "Hairlines between the sections of a long form, with no frame around them.", variants: 1, Demo: BareListDemo },
  { id: "photo-button", title: "PhotoButton", group: "Inputs", description: "A contact's avatar that picks a new photo: a camera and a word on a dark veil on hover and keyboard focus.", variants: 3, Demo: PhotoButtonDemo },
];
