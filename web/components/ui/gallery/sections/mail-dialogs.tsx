// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections (lane L5, mail dialogs and chips): tags in a user's colour, the reader's chips and
// badges, and a team mailbox's internal note.
"use client";

import * as React from "react";
import { IconArrowDown, IconBuilding, IconTag } from "@tabler/icons-react";
import { AvatarCheck } from "../../avatar-check";
import { AvatarFace } from "../../avatar";
import { Badge, BadgeButton } from "../../badge";
import { CopyChip } from "../../copy-chip";
import { StatusPill, Tag } from "../../status-pill";
import { Text } from "../../text";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;
const row: React.CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 };

function TagColoursDemo() {
  return (
    <Specimens>
      <Specimen label="Classification labels (swatch: the admin's colour)">
        <div style={row}>
          <Tag tone="swatch" swatch="#1e6f3d" swatchText="#ffffff" icon={<IconTag {...ic} />}>Internal</Tag>
          <Tag tone="swatch" swatch="#b42318" swatchText="#ffffff" icon={<IconTag {...ic} />}>Confidential</Tag>
          <Tag tone="swatch" swatch="#fde68a" swatchText="#1f2937" icon={<IconTag {...ic} />}>Public</Tag>
        </div>
      </Specimen>
      <Specimen label="Mail tags (label: the user's tag palette) · removable · truncated · dot">
        <div style={row}>
          <Tag tone="label" paletteClassName="tag-fill-blue-500 border-blue-500/30 text-blue-700 dark:text-blue-300">Suppliers</Tag>
          <Tag tone="label" paletteClassName="tag-fill-green-500 border-green-500/30 text-green-700 dark:text-green-300" onRemove={() => {}} removeLabel="Remove tag">Paid</Tag>
          <Tag tone="label" truncate style={{ maxWidth: 140 }} paletteClassName="tag-fill-amber-500 border-amber-500/30 text-amber-700 dark:text-amber-300">Customers/Sea Breeze Resort</Tag>
          <Tag tone="label" shape="dot" title="Suppliers" paletteClassName="tag-fill-blue-500 border-blue-500/30 text-blue-700 dark:text-blue-300">
            <span aria-hidden="true">S</span>
            <span className="xs-sr">Suppliers</span>
          </Tag>
        </div>
      </Specimen>
    </Specimens>
  );
}

function ReaderChipsDemo() {
  return (
    <Specimens>
      <Specimen label="Importance · external sender · team">
        <div style={row}>
          <Badge variant="destructive"><span aria-hidden="true">!</span>High importance</Badge>
          <Badge variant="secondary"><IconArrowDown {...ic} />Low importance</Badge>
          <Badge variant="warning"><IconBuilding {...ic} />External</Badge>
          <BadgeButton variant="warning" aria-expanded="true"><IconBuilding {...ic} />External</BadgeButton>
          <StatusPill tone="ok">Done</StatusPill>
          <Tag>Priya Menon</Tag>
        </div>
      </Specimen>
      <Specimen label="Verification code (CopyChip): at rest · copied">
        <div style={row}>
          <CopyChip value="482913" aria-label="Copy code 482913" />
          <CopyChip value="482913" copied aria-label="Copy code 482913" />
        </div>
      </Specimen>
      <Specimen label="Internal note (a team mailbox)">
        <div className="xs-note" style={{ padding: 12, maxWidth: 360 }}>
          <Text as="div" size="sm" weight="semibold">Anil Kumar · 10:42 IST</Text>
          <Text as="p" size="sm" style={{ margin: "4px 0 0" }}>Invoice KST/24-25/0187 for ₹1,42,380 is paid; please file it.</Text>
        </div>
      </Specimen>
    </Specimens>
  );
}

function MailSurfacesDemo() {
  return (
    <Specimens>
      <Specimen label="Avatar as a selection checkbox: off · on">
        <div style={row}>
          <AvatarCheck checked={false} label="Select Rajesh Pillai"><AvatarFace size="md" initials="RP" /></AvatarCheck>
          <AvatarCheck checked label="Select Anil Kumar"><AvatarFace size="md" initials="AK" /></AvatarCheck>
        </div>
      </Specimen>
      <Specimen label="Quote fold in the composer">
        <div style={row}>
          <span className="xs-quote-toggle" role="presentation">•••</span>
        </div>
      </Specimen>
      <Specimen label="Docked window · inline reply card">
        <div style={{ display: "grid", gap: 12 }}>
          <div className="xs-dock-window" data-placement="docked" style={{ padding: 12, width: 280 }}>
            <Text weight="semibold">New message</Text>
            <Text as="p" size="sm" tone="muted" style={{ margin: "4px 0 0" }}>To Sea Breeze Resort Kitchen</Text>
          </div>
          <div className="xs-dock-window" data-placement="inline" style={{ padding: 12, width: 280 }}>
            <Text size="sm">Re: Order: 25 kg cardamom, 10 kg pepper</Text>
          </div>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "tag-colours", title: "Tag in a user's colour", group: "Data", description: "Classification labels in the admin's colour, mail tags in the user's palette: removable, truncated, the one-letter dot.", variants: 7, Demo: TagColoursDemo },
  { id: "mail-surfaces", title: "Mail surfaces", group: "Data", description: "AvatarCheck (an avatar that selects), the composer's quote fold, the docked compose window and the inline reply card.", variants: 5, Demo: MailSurfacesDemo },
  { id: "mail-chips", title: "Mail chips and badges", group: "Data", description: "Importance, external sender, done and assignee on the library's Badge, StatusPill and Tag; the verification code chip; an internal note.", variants: 8, Demo: ReaderChipsDemo },
];
