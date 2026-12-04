// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: the message reader's parts (reader.tsx, styles/reader.css): the mock's .read pane.
"use client";

import {
  AlertTriangle,
  Archive,
  CheckCircle,
  ChevronDown,
  Download,
  FileText,
  Forward,
  Image as IconImage,
  MailCheck,
  MoreVertical,
  Paperclip,
  Reply,
  ShieldCheck,
  Star,
  Trash,
  X,
} from "@/components/icons";
import { Button } from "../../button";
import { IconButton } from "../../icon-button";
import { Badge } from "../../badge";
import { Text } from "../../text";
import { MenuPanelItem, MenuPanelSeparator } from "../../dropdown-menu";
import {
  AttachmentChipButton,
  AttachmentOpen,
  AttachmentTileButton,
  ReaderAvatarButton,
  ReaderDockButton,
  ReaderFold,
  ReaderMorePanel,
  ReaderNameButton,
  ReaderNotice,
  ReaderStar,
  ReaderSubject,
} from "../../reader";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function HeaderDemo() {
  return (
    <Specimens>
      <Specimen label="Pane: toolbar band · subject · sender line · body card">
        <div className="xs-reader" style={{ width: 640 }}>
          <div className="xs-reader-band flex items-center gap-1 px-3 py-2" data-edge="bottom">
            <IconButton label="Reply" tone="muted"><Reply {...ic} /></IconButton>
            <IconButton label="Forward" tone="muted"><Forward {...ic} /></IconButton>
            <IconButton label="Archive" tone="muted"><Archive {...ic} /></IconButton>
            <IconButton label="Delete" tone="muted"><Trash {...ic} /></IconButton>
            <span className="xs-reader-vsep" aria-hidden="true" />
            <IconButton label="More actions" tone="muted"><MoreVertical {...ic} /></IconButton>
          </div>
          <div className="xs-reader-band flex items-start gap-2 px-5 pt-4 pb-3" data-edge="bottom">
            <ReaderSubject className="flex-1">Quote: 500 kg green cardamom, 8 mm bold</ReaderSubject>
            <Badge variant="secondary">Inbox</Badge>
            <Badge variant="warning">Important</Badge>
            <ReaderStar icon={Star} on />
          </div>
          <div className="flex items-start gap-3 px-5 py-3">
            <ReaderAvatarButton title="Rajesh Pillai">
              <span className="xs-avatar" data-size="md" aria-hidden="true">RP</span>
            </ReaderAvatarButton>
            <div className="min-w-0 flex-1">
              <ReaderNameButton weight="semibold">Rajesh Pillai</ReaderNameButton>
              <Text as="div" size="sm" tone="muted">rajesh@kovalamspice.in · to me, Anita</Text>
            </div>
            <Text size="sm" tone="muted" numeric>10:42 IST</Text>
          </div>
          <div className="xs-reader-scroll px-5 pb-5" data-ground="sunken">
            <div className="xs-reader-body p-4" data-canvas="app">
              <Text as="p">Namaste Anita, please find our quote for 500 kg at ₹1,42,380 including GST. Dispatch from Kovalam within four working days.</Text>
            </div>
          </div>
        </div>
      </Specimen>
      <Specimen label="Subject: display (default) · plain (conversation layout) · star off">
        <div className="flex flex-col gap-2" style={{ width: 520 }}>
          <ReaderSubject>GST invoice KS-2291 for November</ReaderSubject>
          <ReaderSubject plain>GST invoice KS-2291 for November</ReaderSubject>
          <ReaderStar icon={Star} on={false} />
        </div>
      </Specimen>
      <Specimen label="Folded message of a conversation">
        <div style={{ width: 520 }}>
          <ReaderFold className="flex w-full items-center gap-3 px-4 py-3">
            <Text weight="semibold">Anil Kumar</Text>
            <Text tone="muted" truncate className="flex-1 text-start">Sure, I will raise the PO by Friday</Text>
            <Text size="sm" tone="muted" numeric>Yesterday</Text>
          </ReaderFold>
        </div>
      </Specimen>
    </Specimens>
  );
}

function NoticeDemo() {
  return (
    <Specimens>
      <Specimen label="Info · warn · bad · ok, with label, description, actions">
        <div className="xs-reader-notices" style={{ width: 560 }}>
          <ReaderNotice
            tone="info"
            icon={<IconImage />}
            label="External content"
            title="Pictures from kovalamspice.in are off"
            actions={<><Button variant="secondary" size="sm">Show once</Button><Button variant="secondary" size="sm">Always from this sender</Button></>}
          />
          <ReaderNotice tone="warn" icon={<AlertTriangle />} label="Sender check" title="Could not verify accounts@kovalam-spice.co" description="The address is new to you. Check before you pay." />
          <ReaderNotice tone="bad" icon={<AlertTriangle />} label="Sender check" title="This message failed DMARC" description="It may not be from kovalamspice.in" />
          <ReaderNotice
            tone="info"
            icon={<MailCheck />}
            label="Read receipt"
            title="Rajesh asks for a read receipt"
            actions={<><Button variant="secondary" size="sm" leadingIcon={<MailCheck {...ic} />}>Send receipt</Button><Button variant="secondary" size="sm" leadingIcon={<X {...ic} />}>Ignore</Button></>}
          />
          <ReaderNotice tone="ok" icon={<CheckCircle />} title="Read receipt sent" />
        </div>
      </Specimen>
      <Specimen label="Authentication results (message details)">
        <div className="flex flex-wrap gap-2" style={{ width: 560 }}>
          <span className="xs-reader-auth" data-tone="ok"><ShieldCheck aria-hidden="true" /><span className="xs-reader-auth-name">SPF</span><span className="xs-reader-auth-result">Pass</span></span>
          <span className="xs-reader-auth" data-tone="bad"><X aria-hidden="true" /><span className="xs-reader-auth-name">DKIM</span><span className="xs-reader-auth-result">Fail</span><span className="xs-reader-auth-extra">· kovalamspice.in</span></span>
          <span className="xs-reader-auth" data-tone="warn"><AlertTriangle aria-hidden="true" /><span className="xs-reader-auth-name">Spam score</span><span className="xs-reader-auth-result">3.4</span></span>
          <span className="xs-reader-auth"><span className="xs-reader-auth-name">ARC</span><span className="xs-reader-auth-result">None</span></span>
          <span className="xs-reader-auth" data-size="sm" data-tone="warn"><AlertTriangle aria-hidden="true" /><span className="xs-reader-auth-result">Unverified sender</span></span>
          <details open>
            <summary className="xs-reader-summary"><ChevronDown aria-hidden="true" />References (2)</summary>
            <Text as="div" size="xs" mono>&lt;ks-2291@kovalamspice.in&gt;</Text>
          </details>
        </div>
      </Specimen>
    </Specimens>
  );
}

function AttachmentDemo() {
  return (
    <Specimens>
      <Specimen label="Tiles: preview · file type · locked · more · hover actions">
        <div className="grid grid-cols-2 gap-2" style={{ width: 560 }}>
          <div className="xs-att">
            <div className="xs-att-thumb xs-ftype-pdf" aria-hidden="true"><FileText /><span className="xs-att-kind">PDF</span></div>
            <AttachmentOpen aria-label="Open Invoice KS-2291.pdf">
              <span className="xs-att-name">Invoice KS-2291.pdf</span>
              <span className="xs-att-meta">184 KB</span>
            </AttachmentOpen>
            <div className="xs-att-actions">
              <div className="xs-att-more"><IconButton label="Download" tone="muted"><Download {...ic} /></IconButton></div>
            </div>
          </div>
          <div className="xs-att">
            <div className="xs-att-thumb xs-ftype-sheet" aria-hidden="true"><FileText /><span className="xs-att-kind">XLSX</span></div>
            <AttachmentOpen aria-label="Open Price list Dec.xlsx" locked>
              <span className="xs-att-name">Price list Dec.xlsx</span>
              <span className="xs-att-meta">Downloads are off on this device</span>
            </AttachmentOpen>
          </div>
          <AttachmentTileButton>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="xs-att-name">3 more</span>
              <span className="xs-att-meta truncate">Packing list.pdf, Lab report.pdf, Photo 1.jpg</span>
            </span>
            <ChevronDown className="xs-ic" data-size="sm" aria-hidden="true" />
          </AttachmentTileButton>
          <div className="xs-att-head"><Paperclip className="xs-ic" data-size="sm" aria-hidden="true" /><span><b>5 attachments</b> · 2.4 MB</span></div>
        </div>
      </Specimen>
      <Specimen label="Chips: box · pill with type badge · count · file-type colours">
        <div className="flex flex-wrap items-center gap-2" style={{ width: 560 }}>
          <AttachmentChipButton><FileText className="xs-ftype-pdf" aria-hidden="true" /><span>Invoice.pdf</span></AttachmentChipButton>
          <AttachmentChipButton pill><span className="xs-att-chip-badge xs-ftype-pdf" aria-hidden="true"><FileText /></span><span>Invoice.pdf</span></AttachmentChipButton>
          <span className="xs-att-chip" data-count="">+2</span>
          {(["image", "video", "audio", "pdf", "sheet", "archive", "doc", "other"] as const).map((k) => (
            <span key={k} className="xs-att-chip"><FileText className={`xs-ftype-${k}`} aria-hidden="true" />{k}</span>
          ))}
        </div>
      </Specimen>
    </Specimens>
  );
}

function PhoneDemo() {
  return (
    <Specimens>
      <Specimen label="Phone: bottom bar (primary · disabled) · More panel open">
        <div className="flex gap-4">
          <div className="xs-reader-dock flex" style={{ width: 360 }}>
            <ReaderDockButton className="grow" icon={<Reply {...ic} />} label="Reply" />
            <ReaderDockButton className="grow" icon={<Forward {...ic} />} label="Forward" />
            <ReaderDockButton className="grow" icon={<Archive {...ic} />} label="Archive" tone="primary" />
            <ReaderDockButton className="grow" icon={<Trash {...ic} />} label="Delete" disabled />
          </div>
          <div style={{ position: "relative", width: 280, height: 260, overflow: "hidden" }}>
            <ReaderMorePanel open label="More actions" className="absolute inset-0">
              <div className="xs-reader-more-head px-4 py-3"><span className="xs-reader-more-title">More actions</span></div>
              <MenuPanelItem>Mark as unread</MenuPanelItem>
              <MenuPanelItem>Move to</MenuPanelItem>
              <MenuPanelSeparator />
              <MenuPanelItem danger>Report phishing</MenuPanelItem>
            </ReaderMorePanel>
          </div>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "reader-header", title: "Reader pane", group: "Data", description: "The message reader: toolbar band, subject, sender line, body card, folded message.", variants: 6, Demo: HeaderDemo, wide: true },
  { id: "reader-notices", title: "Reader notices and details", group: "Data", description: "External content, sender check, read receipt; authentication results.", variants: 10, Demo: NoticeDemo, wide: true },
  { id: "reader-attachments", title: "Attachments", group: "Data", description: "Attachment tiles and chips, with the file-type colours.", variants: 14, Demo: AttachmentDemo, wide: true },
  { id: "reader-phone", title: "Reader on a phone", group: "Data", description: "The bottom bar and the More panel.", variants: 4, Demo: PhoneDemo, wide: true },
];
