// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: a mail conversation (thread header, message cards folded and unfolded, attachments,
// a thread child row) and the structured cards inside a message (parcel, flight, calendar invitation),
// with the copy chip. Styles: styles/conversation.css.
"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Check,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Forward,
  HelpCircle,
  MapPin,
  Package,
  Paperclip,
  Plane,
  Reply,
  ReplyAll,
  ShoppingBag,
  Star,
  Truck,
  Users,
  X,
} from "@/components/icons";
import { AvatarFace, avatarColor, avatarInitials } from "../../avatar";
import { Badge } from "../../badge";
import { Banner } from "../../banner";
import { Button } from "../../button";
import { CopyChip } from "../../copy-chip";
import { IconButton } from "../../icon-button";
import { KeyValueList } from "../../key-value";
import {
  MailText,
  MessageAttachment,
  MessageAttachmentMore,
  MessageCard,
  MessageCardActions,
  MessageCardBody,
  MessageCardHead,
  MessageCardScheduled,
  ThreadHeader,
} from "../../message-card";
import {
  SmartCard,
  SmartCardActionsSep,
  SmartCardChoice,
  SmartCardEyebrowNote,
  SmartCardHint,
  SmartCardMeta,
  SmartCardNote,
  SmartCardText,
  SmartCardValue,
} from "../../smart-card";
import { Spinner } from "../../spinner";
import { StatusPill } from "../../status-pill";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function Face({ name, email }: { name: string; email: string }) {
  return <AvatarFace size="md" tone="person" color={avatarColor(name, email)} initials={avatarInitials(name, email)} />;
}

function ConversationDemo() {
  const [open, setOpen] = React.useState("m2");
  const toggle = (id: string) => setOpen((o) => (o === id ? "" : id));
  return (
    <Specimens>
      <Specimen label="Conversation: header, folded unread, folded read, unfolded with attachments and actions" wide>
        <Pane ground="bg" style={{ maxWidth: 720, padding: 0 }}>
          <ThreadHeader
            leading={<IconButton label="Back to the list" size="icon"><ArrowLeft {...ic} data-flip-rtl="" /></IconButton>}
            title="Quote: 500 kg green cardamom, 8 mm bold"
            subtitle="3 messages"
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12 }}>
            <MessageCard expanded={open === "m1"} unread>
              <MessageCardHead
                expanded={open === "m1"}
                onClick={() => toggle("m1")}
                avatar={<Face name="Anil Kumar" email="anil@kovalamspice.example" />}
                from="Anil Kumar (Accounts)"
                badges={<Badge variant="info"><CalendarClock {...ic} />Scheduled</Badge>}
                flags={<Paperclip {...ic} data-tone="muted" />}
                time={<MessageCardScheduled icon={<CalendarClock {...ic} />}>Tomorrow, 09:00 IST</MessageCardScheduled>}
                snippet="Invoice for ₹1,42,380 including 5% GST is attached. Please check the HSN codes before we file."
              />
            </MessageCard>
            <MessageCard expanded={open === "m3"}>
              <MessageCardHead
                expanded={open === "m3"}
                onClick={() => toggle("m3")}
                avatar={<Face name="Priya Menon" email="priya@kovalamspice.example" />}
                from="Me"
                badges={<Badge variant="destructive">Draft</Badge>}
                time="Yesterday, 18:20 IST"
                snippet="Rajesh, can we move the pepper to the second truck?"
              />
            </MessageCard>
            <MessageCard expanded={open === "m2"}>
              <MessageCardHead
                expanded={open === "m2"}
                onClick={() => toggle("m2")}
                avatar={<Face name="Rajesh Pillai" email="rajesh@malabar.example" />}
                from="Rajesh Pillai"
                flags={<><Star {...ic} data-tone="warn" data-fill="" /><Paperclip {...ic} data-tone="muted" /></>}
                time="10:42 IST"
              />
              {open === "m2" && (
                <MessageCardBody>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "12px 12px 0" }}>
                    <MessageAttachment icon={<FileText {...ic} />} actionLabel="Preview" name="Quote MAL-Q-2291.pdf" size="182 KB" actionIcon={<Eye {...ic} />} />
                    <MessageAttachment icon={<FileText {...ic} />} actionLabel="Download" name="Rates December.xlsx" size="24 KB" actionIcon={<Download {...ic} />} />
                    <MessageAttachment icon={<FileText {...ic} />} name="Truck permit.pdf" size="96 KB" locked title="Downloads are off on this device" />
                    <MessageAttachmentMore>Show 2 more</MessageAttachmentMore>
                  </div>
                  <Banner variant="neutral" icon={false} actions={<Button variant="ghost" size="sm">Load pictures</Button>}>
                    Pictures from the internet are off for this message.
                  </Banner>
                  <div style={{ padding: 12 }}>
                    <MailText>
                      Namaskaram Anitha, following our call, here are the revised rates for the December lot. Prices hold until 15 December, and freight to the Kovalam warehouse is included.
                      {"\n\n"}Details: <a href="#rates">https://malabar.example/rates/dec</a>
                    </MailText>
                  </div>
                  <MessageCardActions>
                    <Button variant="secondary" size="sm" leadingIcon={<Reply {...ic} />}>Reply</Button>
                    <Button variant="secondary" size="sm" leadingIcon={<ReplyAll {...ic} />}>Reply all</Button>
                    <Button variant="secondary" size="sm" leadingIcon={<Forward {...ic} />}>Forward</Button>
                  </MessageCardActions>
                </MessageCardBody>
              )}
            </MessageCard>
          </div>
        </Pane>
      </Specimen>
      <Specimen label="Thread child rows (list row, free layout): unread, read, selected">
        <Pane style={{ width: 420, padding: 0 }}>
          {[
            { from: "Rajesh Pillai", snip: "Cloves are short this month, so we can send 30 kg now.", time: "10:42", unread: true },
            { from: "Me", snip: "Please confirm the truck for Friday.", time: "09:15" },
            { from: "Rajesh Pillai", snip: "Truck booked for Friday morning.", time: "Mon", selected: true },
          ].map((r, i) => (
            <div key={i} className="xs-row" data-layout="free" data-unread={r.unread ? "" : undefined} aria-current={r.selected ? "true" : undefined} style={{ paddingInlineStart: 40 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="xs-row-dot" aria-hidden="true" />
                <span className="xs-row-from" style={{ maxWidth: 130 }}>{r.from}</span>
                {r.unread ? <Star {...ic} data-size="xs" data-tone="warn" data-fill="" /> : <Reply {...ic} data-size="xs" data-tone="muted" />}
                <span className="xs-row-snip" style={{ flex: 1, minWidth: 0 }}>{r.snip}</span>
                <span className="xs-row-time">{r.time}</span>
              </div>
            </div>
          ))}
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function SmartCardsDemo() {
  const [answer, setAnswer] = React.useState<"accepted" | "tentative" | "declined" | null>("accepted");
  return (
    <Specimens>
      <Specimen label="Parcel in transit (copy chip, link with its host)">
        <Pane style={{ maxWidth: 520 }}>
          <SmartCard
            name="Parcel"
            icon={<Truck {...ic} />}
            eyebrow={<>Order · Blue Dart · <SmartCardEyebrowNote>sent by bluedart.example</SmartCardEyebrowNote></>}
            title="Kerala Spice Traders"
            pills={<StatusPill tone="info">In transit</StatusPill>}
            actions={
              <Button asChild variant="secondary" size="sm">
                <a href="#track" data-wrap="">
                  <Truck {...ic} />
                  Track
                  <span className="xs-smart-link-host">· bluedart.example</span>
                </a>
              </Button>
            }
          >
            <SmartCardMeta icon={<ShoppingBag {...ic} />}>Order <CopyChip value="KST-1187" aria-label="Copy order number KST-1187" /></SmartCardMeta>
            <SmartCardMeta icon={<Package {...ic} />}><SmartCardValue>Green cardamom 8 mm, Black pepper 550 GL</SmartCardValue> and 1 more</SmartCardMeta>
            <SmartCardMeta icon={<Clock {...ic} />}>Expected by Fri, 6 Dec</SmartCardMeta>
          </SmartCard>
        </Pane>
      </Specimen>
      <Specimen label="Flight, cancelled (struck, bad tone)">
        <Pane style={{ maxWidth: 520 }}>
          <SmartCard
            name="Flight booking"
            icon={<Plane {...ic} />}
            tone="bad"
            struck
            eyebrow="Flight · IndiGo"
            title="Kochi → Bengaluru"
            pills={<StatusPill tone="bad">Cancelled</StatusPill>}
            actions={<CopyChip size="md" label="Reference" value="QX7K2M" aria-label="Copy booking reference QX7K2M" copied copiedLabel="Booking reference copied" />}
          >
            <SmartCardMeta icon={<Clock {...ic} />}>
              <SmartCardValue struck>Sat, 7 Dec, 06:10</SmartCardValue> · COK
              <SmartCardHint>local time</SmartCardHint>
            </SmartCardMeta>
            <SmartCardMeta icon={<Users {...ic} />}>Anitha Nair, Priya Menon</SmartCardMeta>
          </SmartCard>
        </Pane>
      </Specimen>
      <Specimen label="Calendar invitation: answers (pressed), notices, proposed changes, calendar actions" wide>
        <Pane style={{ maxWidth: 720 }}>
          <SmartCard
            as="div"
            icon={<Calendar {...ic} />}
            tone={answer === "accepted" ? "ok" : answer === "tentative" ? "warn" : answer === "declined" ? "bad" : "info"}
            eyebrow="Invitation"
            title="Team lunch on Friday at 1:00"
            side={
              <>
                <Badge variant="secondary">Updated (2)</Badge>
                <Button variant="ghost" size="xs" aria-expanded leadingIcon={<ChevronUp {...ic} />}>Collapse</Button>
              </>
            }
            pills={
              <>
                <StatusPill tone="ok">In your calendar</StatusPill>
                <StatusPill tone="info">You organise</StatusPill>
                <StatusPill tone="neutral">Optional</StatusPill>
              </>
            }
            notes={
              <>
                <SmartCardText>Priya Menon asked for a new time.</SmartCardText>
                <SmartCardText note>Note: “Could we make it 1:30?”</SmartCardText>
                <Banner layout="callout" variant="warning">The sender is not the organiser of this meeting.</Banner>
                <SmartCardNote title="Proposed changes">
                  <KeyValueList layout="stacked" items={[{ label: "Time", value: "Fri 13:00 → Fri 13:30" }]} />
                </SmartCardNote>
              </>
            }
            actions={
              <>
                <SmartCardChoice tone="ok" pressed={answer === "accepted"} onClick={() => setAnswer("accepted")} icon={<Check {...ic} />}>Accept</SmartCardChoice>
                <SmartCardChoice tone="warn" pressed={answer === "tentative"} onClick={() => setAnswer("tentative")} icon={<HelpCircle {...ic} />}>Maybe</SmartCardChoice>
                <SmartCardChoice tone="bad" pressed={answer === "declined"} onClick={() => setAnswer("declined")} icon={<X {...ic} />}>Decline</SmartCardChoice>
                <SmartCardActionsSep />
                <Button variant="secondary" size="sm" leadingIcon={<CalendarCheck {...ic} />}>Apply proposal</Button>
                <Button variant="secondary" size="sm" disabled leadingIcon={<Forward {...ic} />}>Forward</Button>
                <Button variant="ghost" size="sm" leadingIcon={<Calendar {...ic} />} trailingIcon={<ArrowRight {...ic} data-flip-rtl="" />}>View in calendar</Button>
              </>
            }
          >
            <SmartCardMeta icon={<Clock {...ic} />}>Fri, 6 Dec, 13:00 – 14:00 IST</SmartCardMeta>
            <SmartCardMeta icon={<MapPin {...ic} />}>Lighthouse Beach Cafe, Kovalam</SmartCardMeta>
            <SmartCardMeta icon={<Users {...ic} />}>Organiser <SmartCardValue>Priya Menon</SmartCardValue></SmartCardMeta>
          </SmartCard>
        </Pane>
      </Specimen>
      <Specimen label="Loading and error">
        <Pane style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: 8 }}>
          <SmartCard as="div" tone="neutral" icon={<Calendar {...ic} />}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><Spinner size="sm" />Loading event details…</span>
          </SmartCard>
          <SmartCard as="div" tone="bad" icon={<ExternalLink {...ic} />} eyebrow="Invitation" title="The invitation could not be read" />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "conversation",
    title: "ThreadHeader, MessageCard, MessageAttachment, MailText",
    group: "Data",
    description: "A conversation: subject heading with count; message cards that fold to a header (unread bar, scheduled, draft, flags, snippet); attachments (preview, download, locked, more); plain-text body; action row; thread child rows.",
    variants: 11,
    Demo: ConversationDemo,
    wide: true,
  },
  {
    id: "smart-card",
    title: "SmartCard, SmartCardChoice, CopyChip",
    group: "Data",
    description: "Structured cards in a message: tone disc, eyebrow, title (struck when cancelled), status pills, meta rows, notes, answer choices, link with host, copy chip; loading and error.",
    variants: 10,
    Demo: SmartCardsDemo,
    wide: true,
  },
];
