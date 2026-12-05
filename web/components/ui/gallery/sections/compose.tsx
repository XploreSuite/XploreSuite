// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: compose parts (compose.tsx), the mail composer's own pieces.
import { AlertCircle, Check, FileText, Paperclip, Pencil, Save, Search, Users, X } from "@/components/icons";
import { AvatarFace } from "../../avatar";
import { IconButton } from "../../icon-button";
import { Text } from "../../text";
import {
  ComposeAccount,
  ComposeAttachment,
  ComposeBody,
  ComposeCaret,
  ComposeChip,
  ComposeDropOverlay,
  ComposeField,
  ComposeInput,
  ComposeSelect,
  ComposeSuggestion,
  ComposeSuggestions,
  ComposeTextButton,
  ComposeUpload,
} from "../../compose";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;
const line = { display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", borderBottom: "1px solid var(--xs-c-border)", position: "relative" } as const;

function ComposeLinesDemo() {
  return (
    <Specimens>
      <Specimen label="From (account pill, bare select) · To (chips ok · warn · bad · editing · dragging, caret) · subject">
        <div className="xs-compose" style={{ width: 640 }}>
          <div style={line}>
            <Text tone="muted" style={{ minWidth: 64 }}>From:</Text>
            <ComposeAccount colour="var(--xs-c-app-saffron)">Kovalam Spice</ComposeAccount>
            <ComposeSelect aria-label="From" defaultValue="a">
              <option value="a">Anita Menon &lt;anita@kovalamspice.in&gt;</option>
              <option value="b">Orders &lt;orders@kovalamspice.in&gt;</option>
            </ComposeSelect>
          </div>
          <div style={line}>
            <Text tone="muted" id="gal-to" style={{ minWidth: 64 }}>To:</Text>
            <ComposeField style={{ flex: 1 }}>
              <ComposeChip tabIndex={0}>Ravi Nair</ComposeChip>
              <ComposeChip tone="ok"><Check {...ic} data-tone="ok" />Priya (verified)</ComposeChip>
              <ComposeChip tone="warn">accounts@vendor.example</ComposeChip>
              <ComposeCaret />
              <ComposeChip tone="bad"><AlertCircle {...ic} data-tone="bad" />ravi@@kovalam</ComposeChip>
              <ComposeChip editing><ComposeInput size="sm" aria-label="Edit address" defaultValue="meera@kovalamspice.in" /></ComposeChip>
              <ComposeChip dragging>Suresh</ComposeChip>
              <ComposeInput type="search" aria-labelledby="gal-to" placeholder="" />
            </ComposeField>
          </div>
          <div style={line}>
            <Text tone="muted" style={{ minWidth: 64 }}>Cc:</Text>
            <ComposeField invalid style={{ flex: 1 }}>
              <ComposeInput type="search" aria-label="Cc" defaultValue="not an address" />
            </ComposeField>
          </div>
          <div style={{ ...line, borderBottom: 0 }}>
            <Text tone="muted" style={{ minWidth: 64 }}>Subject:</Text>
            <ComposeInput size="lg" aria-label="Subject" placeholder="Subject" defaultValue="Quotation for 40 kg pepper, ₹1,42,380" />
          </div>
        </div>
      </Specimen>
      <Specimen label="Suggestions (open, second row active, directory search)">
        <div style={{ position: "relative", width: 420, height: 200 }}>
          <ComposeSuggestions
            aria-label="Suggestions for To"
            style={{ top: 0, insetInlineStart: 0, insetInlineEnd: 0 }}
            actions={
              <ComposeSuggestion action muted data-sep="">
                <Search {...ic} />
                <span className="xs-option-text"><span>Search the directory</span></span>
              </ComposeSuggestion>
            }
          >
            <ComposeSuggestion>
              <AvatarFace size="xs" initials="RN" />
              <span className="xs-option-text"><span>Ravi Nair &lt;ravi@kovalamspice.in&gt;</span></span>
            </ComposeSuggestion>
            <ComposeSuggestion active>
              <AvatarFace size="xs" glyph={<Users {...ic} />} />
              <span className="xs-option-text"><span>Packing team · 6 members</span></span>
            </ComposeSuggestion>
          </ComposeSuggestions>
        </div>
      </Specimen>
    </Specimens>
  );
}

function ComposeAttachDemo() {
  return (
    <Specimens>
      <Specimen label="Attachments: ready · uploading 40 % · uploading (unknown) · failed">
        <div className="xs-compose" style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: 12, width: 640 }}>
          <ComposeAttachment>
            <FileText {...ic} />
            <ComposeTextButton>Quotation-Dec.pdf <Text size="xs" tone="muted">(182 KB)</Text></ComposeTextButton>
            <IconButton label="Rename Quotation-Dec.pdf" tone="muted" className="xs-compose-mini"><Pencil {...ic} /></IconButton>
            <IconButton label="Remove Quotation-Dec.pdf" tone="danger" className="xs-compose-mini"><X {...ic} /></IconButton>
          </ComposeAttachment>
          <ComposeAttachment>
            <ComposeUpload label="Stock-sheet.xlsx" value={40} valueText="40 % uploaded" />
            <Paperclip {...ic} />
            <span>Stock-sheet.xlsx</span>
            <Text size="xs" tone="muted" numeric>40%</Text>
          </ComposeAttachment>
          <ComposeAttachment>
            <ComposeUpload label="Photos.zip" valueText="Uploading" />
            <Paperclip {...ic} />
            <span>Photos.zip</span>
          </ComposeAttachment>
          <ComposeAttachment error>
            <AlertCircle {...ic} />
            <span>Invoice-114.pdf</span>
            <Text size="xs" weight="medium">Upload failed</Text>
          </ComposeAttachment>
        </div>
      </Specimen>
      <Specimen label="Plain-text body (error) · drop overlay · saving">
        <div className="xs-compose" style={{ position: "relative", width: 640, height: 160 }}>
          <ComposeBody aria-label="Message" aria-invalid defaultValue={"Namaste Ravi,\n\nThe pepper ships on Monday, 10:42 IST."} style={{ height: 110, padding: "12px 16px" }} />
          <ComposeDropOverlay icon={<Paperclip {...ic} />}>Drop files to attach</ComposeDropOverlay>
        </div>
        <div className="xs-compose-bar" data-tone="tint" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", width: 640 }}>
          <Text size="sm" weight="medium">Quotation for 40 kg pepper</Text>
          <Save {...ic} data-tone="muted" className="xs-ic xs-compose-pulse" />
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "compose-lines",
    title: "Compose lines",
    group: "Inputs",
    description: "The composer's From, recipient and subject lines: bare fields, chips, the suggestion list.",
    variants: 12,
    Demo: ComposeLinesDemo,
    wide: true,
  },
  {
    id: "compose-attachments",
    title: "Compose attachments and body",
    group: "Inputs",
    description: "Attachment tiles with their upload strip, the plain-text body, the drop overlay, the tinted title bar.",
    variants: 8,
    Demo: ComposeAttachDemo,
    wide: true,
  },
];
