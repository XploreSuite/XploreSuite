// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: actions (Button, IconButton, ButtonGroup, SplitButton / MenuButton).
import { Archive as IconArchive, Bold as IconBold, Check as IconCheck, Italic as IconItalic, Trash as IconTrash, Underline as IconUnderline, Send as IconSend, Plus as IconPlus, MoreVertical as IconDotsVertical, AlignLeft as IconAlignLeft } from "@/components/icons";
import { Button } from "../../button";
import { IconButton } from "../../icon-button";
import { ButtonGroup, ChevronDownIcon } from "../../button-group";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function ButtonDemo() {
  return (
    <Specimens>
      <Specimen label="Primary · secondary · ghost (More ▾)">
        <ButtonGroup>
          <Button variant="primary" leadingIcon={<IconCheck {...ic} />}>Accept quote</Button>
          <Button variant="secondary">Counter-offer</Button>
          <Button variant="ghost" aria-haspopup="menu" aria-expanded={false} trailingIcon={<ChevronDownIcon />}>More</Button>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Quiet · danger · link">
        <ButtonGroup>
          <Button variant="quiet">Cancel</Button>
          <Button variant="danger" leadingIcon={<IconTrash {...ic} />}>Delete conversation</Button>
          <Button variant="link">Show details</Button>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Sizes sm · md · lg">
        <ButtonGroup>
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Loading · disabled">
        <ButtonGroup>
          <Button loading>Saving</Button>
          <Button disabled>Accept quote</Button>
          <Button variant="secondary" disabled>Counter-offer</Button>
          <Button variant="ghost" disabled>More</Button>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Status tones ok · warn · bad: neutral until chosen, the chosen answer filled (Maybe)">
        <ButtonGroup>
          <Button size="sm" variant="secondary" tone="ok" aria-pressed={false}>Accept</Button>
          <Button size="sm" variant="secondary" tone="warn" aria-pressed leadingIcon={<IconCheck {...ic} />}>Maybe</Button>
          <Button size="sm" variant="secondary" tone="bad" aria-pressed={false}>Decline</Button>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Row action (row): lined up with detail rows, like a placeholder">
        <div style={{ width: 280 }}>
          <Button variant="quiet" tone="muted" size="sm" row leadingIcon={<IconAlignLeft className="xs-ic" data-size="sm" aria-hidden="true" />}>
            Add a note…
          </Button>
        </div>
      </Specimen>
      <Specimen label="Icon only (primary · secondary · ghost)">
        <ButtonGroup>
          <Button size="icon" aria-label="New"><IconPlus {...ic} /></Button>
          <Button size="icon" variant="secondary" aria-label="Send"><IconSend {...ic} /></Button>
          <Button size="icon" variant="ghost" aria-label="Archive"><IconArchive {...ic} /></Button>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Field (opens a picker) · on the top bar">
        <ButtonGroup>
          <Button variant="field" style={{ minWidth: 180 }} trailingIcon={<ChevronDownIcon />}>Kovalam warehouse</Button>
          <span style={{ background: "var(--xs-c-top-bg)", padding: 6, borderRadius: "var(--xs-r-control)", display: "inline-flex" }}>
            <Button variant="inverse" size="sm">Reply all</Button>
          </span>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Keyboard focus (as drawn for Tab)">
        <Button variant="primary" className="xs-gal-focus">Accept quote</Button>
      </Specimen>
    </Specimens>
  );
}

function IconButtonDemo() {
  return (
    <Specimens>
      <Specimen label="Sizes sm · md · lg">
        <ButtonGroup>
          <IconButton label="Archive" size="icon-sm"><IconArchive {...ic} /></IconButton>
          <IconButton label="Archive" size="icon"><IconArchive {...ic} /></IconButton>
          <IconButton label="Archive" size="icon-lg"><IconArchive {...ic} /></IconButton>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Toggles (B on, I, U off)">
        <ButtonGroup>
          <IconButton label="Bold" pressed><IconBold {...ic} /></IconButton>
          <IconButton label="Italic" pressed={false}><IconItalic {...ic} /></IconButton>
          <IconButton label="Underline" pressed={false}><IconUnderline {...ic} /></IconButton>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Muted · danger · disabled">
        <ButtonGroup>
          <IconButton label="More" tone="muted"><IconDotsVertical {...ic} /></IconButton>
          <IconButton label="Remove" tone="danger"><IconTrash {...ic} /></IconButton>
          <IconButton label="Archive" disabled><IconArchive {...ic} /></IconButton>
        </ButtonGroup>
      </Specimen>
    </Specimens>
  );
}

function GroupDemo() {
  return (
    <Specimens>
      <Specimen label="Attached group">
        <ButtonGroup attached label="View">
          <Button variant="secondary" size="sm" aria-pressed>Day</Button>
          <Button variant="secondary" size="sm">Week</Button>
          <Button variant="secondary" size="sm">Month</Button>
        </ButtonGroup>
      </Specimen>
      <Specimen label="Split button">
        <div className="xs-split">
          <Button variant="primary">Send</Button>
          <Button variant="primary" data-part="arrow" aria-label="More send options" aria-haspopup="menu" aria-expanded={false}><ChevronDownIcon /></Button>
        </div>
      </Specimen>
      <Specimen label="Split button, secondary">
        <div className="xs-split">
          <Button variant="secondary">Reply</Button>
          <Button variant="secondary" data-part="arrow" aria-label="More reply options" aria-haspopup="menu" aria-expanded={false}><ChevronDownIcon /></Button>
        </div>
      </Specimen>
      <Specimen label="Dialog actions (end aligned)" wide>
        <ButtonGroup align="end">
          <Button variant="secondary">Cancel</Button>
          <Button variant="primary">Send counter-offer</Button>
        </ButtonGroup>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "button", title: "Button", group: "Actions", description: "Primary, secondary, ghost, quiet, danger, link, field, inverse; three sizes; status tones; a row action; icon only; loading; disabled; focus.", variants: 23, Demo: ButtonDemo },
  { id: "icon-button", title: "IconButton", group: "Actions", description: "Named icon-only buttons; toggles carry aria-pressed.", variants: 9, Demo: IconButtonDemo },
  { id: "button-group", title: "ButtonGroup, SplitButton", group: "Actions", description: "Attached groups, split buttons and end-aligned dialog actions.", variants: 4, Demo: GroupDemo },
];
