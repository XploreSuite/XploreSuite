// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: text roles (Text) and the parts of the real mail list row.
"use client";

import * as React from "react";
import { Text } from "../../text";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

function TextDemo() {
  return (
    <Specimens>
      <Specimen label="Sizes xs · sm · md · lg">
        <div style={{ display: "grid", gap: 4 }}>
          <Text size="xs" tone="muted" numeric>10:42 IST · 2 attachments</Text>
          <Text size="sm">Revised rates for the December lot, freight to Kovalam included.</Text>
          <Text size="md">Quote: 500 kg green cardamom, 8 mm bold</Text>
          <Text size="lg" weight="semibold">3 conversations selected</Text>
        </div>
      </Specimen>
      <Specimen label="Tones default · muted · subtle · primary · danger · ok · warn">
        <div style={{ display: "grid", gap: 4 }}>
          <Text tone="default">Rajesh Pillai, Malabar Estates</Text>
          <Text tone="muted">No messages in Archive</Text>
          <Text tone="subtle">Optional</Text>
          <Text tone="primary">Select all 1,204 conversations</Text>
          <Text tone="danger" weight="medium">Draft</Text>
          <Text tone="ok">Delivered</Text>
          <Text tone="warn">Waiting for payment of ₹1,42,380</Text>
        </div>
      </Specimen>
      <Specimen label="Weights regular · medium · semibold · bold · truncated">
        <div style={{ display: "grid", gap: 4, width: 220 }}>
          <Text weight="regular">Sea Breeze Resort Kitchen</Text>
          <Text weight="medium">Sea Breeze Resort Kitchen</Text>
          <Text weight="semibold">Sea Breeze Resort Kitchen</Text>
          <Text weight="bold">Sea Breeze Resort Kitchen</Text>
          <Text truncate>Order: 25 kg cardamom, 10 kg pepper, delivered by Saturday morning</Text>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "text", title: "Text", group: "Data", description: "The theme's text roles: four sizes, seven tones, four weights, tabular figures, one-line truncation.", variants: 16, Demo: TextDemo },
];
