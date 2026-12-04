// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: text roles (Text) and the parts of the real mail list row.
"use client";

import * as React from "react";
import { Archive, CalendarClock, ChevronRight, Folder, MessageSquare, Paperclip, Pin, Reply, Star, Trash2 } from "@/components/icons";
import { Badge } from "../../badge";
import { Checkbox } from "../../checkbox";
import { IconButton } from "../../icon-button";
import { ListRow } from "../../list-row";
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
      <Specimen label="Tones default · muted · subtle · primary · bad · ok · warn">
        <div style={{ display: "grid", gap: 4 }}>
          <Text tone="default">Rajesh Pillai, Malabar Estates</Text>
          <Text tone="muted">No messages in Archive</Text>
          <Text tone="subtle">Optional</Text>
          <Text tone="primary">Select all 1,204 conversations</Text>
          <Text tone="bad" weight="medium">Draft</Text>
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

const xs = { className: "xs-ic", "data-size": "xs", "aria-hidden": true } as const;

/** One message row of the real list, drawn from the library parts (as thread-list-item.tsx does). */
function MailRow({ from, subj, snip, time, unread, selected, checked, readFill, pressed, flags, extra, lead, actions, swipe }: {
  from: string; subj: string; snip?: string; time: React.ReactNode; unread?: boolean; selected?: boolean; checked?: boolean; readFill?: boolean; pressed?: boolean;
  flags?: React.ReactNode; extra?: React.ReactNode; lead?: React.ReactNode; actions?: boolean; swipe?: "archive" | "delete";
}) {
  return (
    <div className="xs-row-slot">
      <ListRow layout="free" rowRole="row" unread={unread} checked={checked} readFill={readFill} pressed={pressed} data-unread={unread ? "true" : "false"}
        aria-selected={selected || undefined} aria-current={selected ? "true" : undefined} aria-label={`${from}, ${subj}`} tabIndex={-1} className="group">
        {swipe ? (
          <div aria-hidden className="xs-row-swipe" data-action={swipe} data-commit="" style={{ justifyContent: "flex-start" }}>
            {swipe === "archive" ? <Archive className="xs-ic" /> : <Trash2 className="xs-ic" />}
          </div>
        ) : null}
        <div role="gridcell" className={swipe ? "xs-row-slide" : undefined} style={{ display: "flex", gap: 12, padding: "10px 12px", position: "relative", transform: swipe ? "translateX(72px)" : undefined }}>
          {unread ? <span className="xs-row-dot" data-place="line" aria-hidden="true" /> : null}
          {lead}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="xs-row-from" style={{ flex: 1, minWidth: 0 }}>{from}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{flags}</span>
              {extra}
              <span className="xs-row-time">{time}</span>
            </div>
            <span className="xs-row-subj">{subj}</span>
            {snip ? <span className="xs-row-snip">{snip}</span> : null}
          </div>
        </div>
        {actions ? (
          <div role="gridcell" style={{ position: "absolute", insetInlineEnd: 2, top: 2, bottom: 2, display: "flex" }}>
            <div className="xs-row-actions" style={{ display: "flex", alignItems: "center", gap: 2, paddingInline: 6 }}>
              <IconButton label="Delete" tone="danger"><Trash2 className="xs-ic" data-size="sm" aria-hidden /></IconButton>
              <IconButton label="Star" tone="muted"><Star className="xs-ic" data-size="sm" aria-hidden /></IconButton>
              <IconButton label="Archive" tone="muted"><Archive className="xs-ic" data-size="sm" aria-hidden /></IconButton>
            </div>
          </div>
        ) : null}
      </ListRow>
    </div>
  );
}

function MailRowDemo() {
  return (
    <Specimens>
      <Specimen label="Rows: unread with flags · open (selected) · ticked · read with a conversation count and folder">
        <div role="treegrid" aria-label="Messages" style={{ width: 420, background: "var(--xs-c-surface)" }}>
          <MailRow unread from="Anil Kumar (Accounts)" subj="GST invoice KST/24-25/0187" snip="Invoice for ₹1,42,380 including 5% GST is attached." time="09:15"
            flags={<><span aria-hidden className="xs-row-mark">!</span><Pin {...xs} data-tone="primary" /><Star {...xs} data-tone="warn" data-fill="" /><Paperclip {...xs} data-tone="muted" /></>} />
          <MailRow selected from="Rajesh Pillai, Malabar Estates" subj="Quote: 500 kg green cardamom, 8 mm bold" snip="Revised rates for the December lot, freight to Kovalam included." time="10:42"
            flags={<Reply {...xs} data-tone="muted" />} />
          <MailRow checked from="Sea Breeze Resort Kitchen" subj="Order: 25 kg cardamom, 10 kg pepper" snip="Please deliver by Saturday morning, same rates as last month." time="Yesterday"
            lead={<Checkbox checked aria-label="Select Sea Breeze Resort Kitchen" />} />
          <MailRow from="Priya Menon, Anil Kumar" subj="Team lunch on Friday at 1:00" time="Mon"
            extra={<><Badge variant="secondary"><MessageSquare className="xs-ic" aria-hidden />3</Badge><Badge variant="outline"><Folder className="xs-ic" aria-hidden />Suppliers</Badge></>} />
        </div>
      </Specimen>
      <Specimen label="Scheduled send · Gmail-like read fill · hover actions · long press">
        <div role="treegrid" aria-label="More messages" style={{ width: 420, background: "var(--xs-c-surface)" }}>
          <MailRow from="To: Kovalam Spice team" subj="Stock count on Monday" time="" extra={<Badge variant="info"><CalendarClock className="xs-ic" aria-hidden />Mon 09:00 IST</Badge>} />
          <MailRow readFill from="DMARC reports" subj="DMARC report for kovalamspice.example" time="Mon" />
          <MailRow actions from="Idukki Growers" subj="Pepper harvest estimate" time="2 Dec" />
          <MailRow pressed from="Malabar Estates" subj="Freight booking confirmed" time="1 Dec" />
        </div>
      </Specimen>
      <Specimen label="Swipe (archive) · conversation expand toggle · draft marker">
        <div role="treegrid" aria-label="Swiped message" style={{ width: 420, background: "var(--xs-c-surface)" }}>
          <MailRow swipe="archive" from="Sea Breeze Resort Kitchen" subj="Payment received" time="11:02" />
          <MailRow from="Rajesh Pillai" subj="Re: cardamom quote" time="10:50"
            lead={<IconButton label="Expand conversation" className="xs-row-expand" data-bare=""><ChevronRight className="xs-ic" aria-hidden /></IconButton>}
            extra={<Text tone="bad" weight="medium">Draft</Text>} />
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "mail-row", title: "ListRow in the message list", group: "Data", description: "The real list's row (layout free, a treegrid row): unread, open, ticked, read fill, pressed; flags, counts, folder and scheduled badges, hover actions, swipe, expand toggle, draft.", variants: 12, Demo: MailRowDemo, wide: true },
  { id: "text", title: "Text", group: "Data", description: "The theme's text roles: four sizes, seven tones, four weights, tabular figures, one-line truncation.", variants: 16, Demo: TextDemo },
];
