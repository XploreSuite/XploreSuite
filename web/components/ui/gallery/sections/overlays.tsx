// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: overlays (Menu, ContextMenu, Popover, Tooltip, Dialog, Drawer, Toast, Banner,
// Command palette). Every overlay is drawn OPEN and in place through its presentational part
// (MenuPanel, DialogPanel, DrawerPanel, ToastView, PopoverPanel, TooltipPanel). See ../types.ts.
import {
  Archive as IconArchive,
  Mail as IconMail,
  Reply as IconReply,
  Table as IconTable,
  Trash as IconTrash,
  FolderInput as IconMove,
  Copy as IconCopy,
  Printer as IconPrint,
  Calendar as IconCalendar,
  Users as IconUsers,
  FileText as IconDoc,
  Search as IconSearch,
  Settings as IconSettings,
  Download as IconDownload,
} from "@/components/icons";
import { Button } from "../../button";
import { ButtonGroup } from "../../button-group";
import { Input } from "../../input";
import { MenuPanel, MenuPanelItem, MenuPanelLabel, MenuPanelSeparator } from "../../dropdown-menu";
import { PopoverPanel } from "../../popover";
import { TooltipPanel } from "../../tooltip";
import { DialogPanel } from "../../dialog";
import { DrawerPanel } from "../../drawer";
import { ToastView } from "../../toast";
import { Banner, Callout } from "../../banner";
import { AlertTriangle } from "@/components/icons";
import { Text } from "../../text";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function MenuDemo() {
  return (
    <Specimens>
      <Specimen label="Menu (More ▾), as in the mock">
        <MenuPanel label="More actions">
          <MenuPanelItem icon={<IconReply {...ic} />}>Forward</MenuPanelItem>
          <MenuPanelItem icon={<IconTable {...ic} />}>Add rates to Sheets</MenuPanelItem>
          <MenuPanelItem icon={<IconMail {...ic} />}>Mark as unread</MenuPanelItem>
          <MenuPanelItem icon={<IconArchive {...ic} />}>Archive</MenuPanelItem>
        </MenuPanel>
      </Specimen>
      <Specimen label="Label · shortcuts · submenu · disabled · danger">
        <MenuPanel label="Message">
          <MenuPanelLabel>Message</MenuPanelLabel>
          <MenuPanelItem icon={<IconReply {...ic} />} shortcut="R">Reply</MenuPanelItem>
          <MenuPanelItem icon={<IconMove {...ic} />} submenu open>Move to</MenuPanelItem>
          <MenuPanelItem icon={<IconPrint {...ic} />} disabled hint="Nothing to print offline">Print</MenuPanelItem>
          <MenuPanelSeparator />
          <MenuPanelItem icon={<IconTrash {...ic} />} danger shortcut="Del">Delete conversation</MenuPanelItem>
        </MenuPanel>
      </Specimen>
      <Specimen label="Checkbox and radio rows">
        <MenuPanel label="View">
          <MenuPanelLabel>Show</MenuPanelLabel>
          <MenuPanelItem kind="checkbox" checked>Reading pane</MenuPanelItem>
          <MenuPanelItem kind="checkbox" checked={false}>Conversation view</MenuPanelItem>
          <MenuPanelSeparator />
          <MenuPanelLabel>Sort by</MenuPanelLabel>
          <MenuPanelItem kind="radio" checked>Newest first</MenuPanelItem>
          <MenuPanelItem kind="radio" checked={false}>Amount (₹)</MenuPanelItem>
        </MenuPanel>
      </Specimen>
      <Specimen label="Danger row highlighted · keyboard focus">
        <MenuPanel label="Invoice">
          <MenuPanelItem icon={<IconCopy {...ic} />} className="xs-gal-focus">Duplicate invoice</MenuPanelItem>
          <MenuPanelItem icon={<IconTrash {...ic} />} danger highlighted>Delete invoice INV-2291</MenuPanelItem>
        </MenuPanel>
      </Specimen>
    </Specimens>
  );
}

function ContextMenuDemo() {
  return (
    <Specimens>
      <Specimen label="Right-click menu with header, keycaps, count, submenu open">
        <div style={{ display: "flex", alignItems: "flex-start", gap: 4 }}>
          <MenuPanel label="Kovalam Spice — quote">
            <div className="xs-menu-head">Kovalam Spice · 10:42 IST</div>
            <MenuPanelItem icon={<IconReply {...ic} />} shortcut={<kbd className="xs-menu-kbd" data-keycap="">R</kbd>}>Reply</MenuPanelItem>
            <MenuPanelItem icon={<IconMail {...ic} />}>
              Unread <span className="xs-menu-badge" style={{ marginInlineStart: 8 }}>3</span>
            </MenuPanelItem>
            <MenuPanelItem icon={<IconMove {...ic} />} submenu open>Move to</MenuPanelItem>
            <MenuPanelSeparator />
            <MenuPanelItem icon={<IconTrash {...ic} />} danger shortcut={<kbd className="xs-menu-kbd" data-keycap="">Del</kbd>}>Delete</MenuPanelItem>
          </MenuPanel>
          <MenuPanel label="Move to" style={{ marginTop: 92, minWidth: 180 }}>
            <MenuPanelItem icon={<IconArchive {...ic} />} highlighted>Archive</MenuPanelItem>
            <MenuPanelItem>Suppliers</MenuPanelItem>
            <MenuPanelItem>Quotes 2026</MenuPanelItem>
          </MenuPanel>
        </div>
      </Specimen>
    </Specimens>
  );
}

function PopoverTooltipDemo() {
  return (
    <Specimens>
      <Specimen label="Popover">
        <PopoverPanel aria-label="Cardamom rate">
          <p className="xs-popover-title">Cardamom, 8 mm bold</p>
          <p style={{ margin: "0 0 10px", color: "var(--xs-c-muted)" }}>Malabar Estates quoted ₹2,100/kg for 500 kg, valid until 20 December.</p>
          <ButtonGroup align="end">
            <Button size="sm" variant="secondary">Dismiss</Button>
            <Button size="sm">Add to tracker</Button>
          </ButtonGroup>
        </PopoverPanel>
      </Specimen>
      <Specimen label="Popover fill (a phone: the whole window, no card edge)">
        <div style={{ position: "relative", width: 260, height: 160, border: "1px dashed var(--xs-c-border)" }}>
          <PopoverPanel aria-label="Supplier visit" fill style={{ position: "absolute", inset: 0, width: "auto" }}>
            <p className="xs-popover-title">Supplier visit, Kumily</p>
            <p style={{ margin: 0, color: "var(--xs-c-muted)" }}>Thursday 10 December, 10:00 to 11:30 IST</p>
          </PopoverPanel>
        </div>
      </Specimen>
      <Specimen label="Tooltip">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}>
          <TooltipPanel>Archive (E)</TooltipPanel>
          <TooltipPanel>Sent to Priya Menon at 10:42 IST</TooltipPanel>
        </div>
      </Specimen>
    </Specimens>
  );
}

function DialogDemo() {
  return (
    <Specimens>
      <Specimen label="Dialog md, as in the mock (no close button)">
        <DialogPanel
          static
          modal={false}
          showClose={false}
          title="Send counter-offer?"
          description="We will ask Malabar Estates to hold cardamom at ₹2,100/kg for the full 500 kg until 20 December."
          footer={
            <>
              <Button variant="secondary">Cancel</Button>
              <Button>Send counter-offer</Button>
            </>
          }
        />
      </Specimen>
      <Specimen label="Destructive confirm (alertdialog, sm)">
        <DialogPanel
          static
          modal={false}
          role="alertdialog"
          size="sm"
          showClose={false}
          icon={<span className="xs-dialog-mark" data-tone="danger" aria-hidden="true"><AlertTriangle className="xs-ic" /></span>}
          title="Delete invoice INV-2291?"
          description="₹1,42,380 from Kovalam Spice. This cannot be undone."
          footer={
            <>
              <Button variant="secondary">Cancel</Button>
              <Button variant="danger">Delete invoice</Button>
            </>
          }
        />
      </Specimen>
      <Specimen label="With close button and a field (md)">
        <div style={{ width: 420 }}>
        <DialogPanel
          static
          modal={false}
          title="Rename sheet"
          footer={
            <>
              <Button variant="secondary">Cancel</Button>
              <Button>Rename</Button>
            </>
          }
        >
          <Input aria-label="Sheet name" defaultValue="Spice price tracker" />
        </DialogPanel>
        </div>
      </Specimen>
      <Specimen label="lg with a scrolling body" wide>
        <DialogPanel
          static
          modal={false}
          size="lg"
          scrolling
          title="Purchase order PO-0412"
          description="Drafted from the accepted quote."
          bodyClassName="max-h-40"
          footer={
            <>
              <Button variant="secondary">Close</Button>
              <Button>Send to supplier</Button>
            </>
          }
        >
          {["Cardamom, 8 mm bold · 500 kg · ₹10,50,000", "Black pepper, Malabar garbled · 200 kg · ₹1,28,000", "Cloves, hand-picked · 40 kg · ₹42,800", "Turmeric fingers · 300 kg · ₹51,000", "Nutmeg, whole · 60 kg · ₹36,600", "Packing and freight · ₹14,380"].map((l) => (
            <p key={l} style={{ margin: "0 0 10px" }}>{l}</p>
          ))}
        </DialogPanel>
      </Specimen>
    </Specimens>
  );
}

function DrawerDemo() {
  return (
    <Specimens>
      <Specimen label="Drawer md, from the inline-end edge, over the scrim" wide>
        <div className="xs-scrim" style={{ position: "relative", height: 380, display: "flex", justifyContent: "flex-end", borderRadius: "var(--xs-r-card)", overflow: "hidden", animation: "none" }}>
          <DrawerPanel
            static
            modal={false}
            title="Kovalam Spice"
            description="Supplier · since March 2024"
            footer={
              <>
                <Button variant="secondary">Cancel</Button>
                <Button>Save supplier</Button>
              </>
            }
          >
            <div className="xs-field">
              <label className="xs-label" htmlFor="gal-drawer-gst">GSTIN</label>
              <Input id="gal-drawer-gst" defaultValue="32AABCK1234M1Z5" />
            </div>
            <div className="xs-field">
              <label className="xs-label" htmlFor="gal-drawer-terms">Payment terms</label>
              <Input id="gal-drawer-terms" defaultValue="Net 30" />
            </div>
            <Text as="p" tone="muted" style={{ margin: "12px 0 0" }}>Outstanding: ₹1,42,380 across 3 invoices.</Text>
          </DrawerPanel>
        </div>
      </Specimen>
    </Specimens>
  );
}

function ToastDemo() {
  const noop = () => {};
  return (
    <Specimens>
      <Specimen label="Success with Undo, as in the mock">
        <ToastView toast={{ type: "success", title: "Quote accepted. Purchase order PO-0412 drafted.", duration: 0, action: { label: "Undo", onClick: noop } }} />
      </Specimen>
      <Specimen label="Info · warning · error">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <ToastView toast={{ type: "info", title: "Marked as unread", duration: 0 }} />
          <ToastView toast={{ type: "warning", title: "Storage almost full", message: "9.2 GB of 10 GB used.", duration: 0, action: { label: "Free up space", onClick: noop } }} />
          <ToastView toast={{ type: "error", title: "Could not send counter-offer", message: "Malabar Estates' server did not answer.", duration: 0, action: { label: "Retry", onClick: noop } }} />
        </div>
      </Specimen>
      <Specimen label="Progress (40%) · working · countdown held">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <ToastView toast={{ type: "info", title: "Uploading invoices.zip", message: "12 of 30 files", progress: 0.4 }} />
          <ToastView toast={{ type: "info", title: "Preparing export", progress: null }} />
          <ToastView toast={{ type: "success", title: "Conversation archived", duration: 5000, action: { label: "Undo", onClick: noop } }} />
        </div>
      </Specimen>
      <Specimen label="Stacked, two actions">
        <div className="xs-toast-stack" style={{ display: "flex", flexDirection: "column" }}>
          <ToastView toast={{ type: "success", title: "Rates added to Spice price tracker", duration: 0 }} />
          <ToastView toast={{ type: "info", title: "Sending in 5 s", duration: 0, action: { label: "Undo send", onClick: noop }, secondaryAction: { label: "Send now", onClick: noop } }} />
        </div>
      </Specimen>
    </Specimens>
  );
}

function BannerDemo() {
  return (
    <Specimens>
      <Specimen label="Bars: info · success · warning · danger" wide>
        <div style={{ display: "flex", flexDirection: "column", border: "1px solid var(--xs-c-border)", borderRadius: "var(--xs-r-card)", overflow: "hidden" }}>
          <Banner variant="info" onDismiss={() => {}} dismissLabel="Close" actions={<Button size="sm" variant="secondary">Open settings</Button>}>Mail is kept on this device for 30 days.</Banner>
          <Banner variant="success" onDismiss={() => {}} dismissLabel="Close">Payment of ₹1,42,380 from Kovalam Spice received at 10:42 IST.</Banner>
          <Banner variant="warning" actions={<Button size="sm" variant="secondary">Free up space</Button>}>Storage almost full: 9.2 GB of 10 GB used.</Banner>
          <Banner variant="danger" actions={<Button size="sm" variant="secondary">Retry</Button>}>You are offline. Changes will sync when the connection is back.</Banner>
        </div>
      </Specimen>
      <Specimen label='The "install the app" prompt (bar)' wide>
        <Banner variant="neutral" icon={<IconDownload />} title="Install XploreSuite" onDismiss={() => {}} dismissLabel="Not now" actions={<Button size="sm">Install</Button>}>
          Open mail, sheets and invoices from your dock, even offline.
        </Banner>
      </Specimen>
      <Specimen label="Welcome tip (callout)">
        <div style={{ maxWidth: 420 }}>
          <Callout
            variant="tip"
            title="Welcome to XploreSuite"
            onDismiss={() => {}}
            dismissLabel="Dismiss"
            actions={
              <>
                <Button size="sm" variant="secondary">Start tour</Button>
                <Button size="sm">Got it</Button>
              </>
            }
          >
            <ul>
              <li>Press C to write a message.</li>
              <li>Press ? to see every shortcut.</li>
              <li>Calendar, Contacts and Settings are in the bar on the left.</li>
            </ul>
          </Callout>
        </div>
      </Specimen>
      <Specimen label="Callouts: info · success · warning · danger">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 420 }}>
          <Callout variant="info" title="GST rates changed">From 1 January cardamom is taxed at 5%.</Callout>
          <Callout variant="success">Bank account verified.</Callout>
          <Callout variant="warning" title="Quote expires soon">Malabar Estates holds ₹2,100/kg until 20 December.</Callout>
          <Callout variant="danger" title="Invoice overdue" actions={<Button size="sm" variant="secondary">Send reminder</Button>}>INV-2291 for ₹1,42,380 is 12 days late.</Callout>
        </div>
      </Specimen>
    </Specimens>
  );
}

function CommandDemo() {
  const rows: { icon: typeof IconMail; label: string; source?: string; keys?: string[]; group?: string }[] = [
    { icon: IconMail, label: "Write a message", keys: ["C"], group: "Mail" },
    { icon: IconArchive, label: "Archive conversation", keys: ["E"] },
    { icon: IconCalendar, label: "New event", source: "Calendar", group: "Apps" },
    { icon: IconUsers, label: "Open Kovalam Spice", source: "Contacts" },
    { icon: IconDoc, label: "Spice price tracker", source: "Sheets" },
    { icon: IconSettings, label: "Settings", keys: ["G", "S"] },
  ];
  return (
    <Specimens>
      <Specimen label="Command palette (open, second row active)" wide>
        <div className="xs-cmd-palette" data-static="" style={{ maxWidth: 560 }} role="dialog" aria-label="Commands">
          <div className="xs-cmd-inputrow">
            <IconSearch aria-hidden="true" />
            <input className="xs-cmd-input h-12" placeholder="Type a command or search" defaultValue="" aria-label="Commands" />
            <kbd className="xs-kbd">Esc</kbd>
          </div>
          <ul className="xs-cmd-list m-0 list-none" role="listbox" aria-label="Commands">
            {rows.map((r, i) => (
              <li key={r.label} role="presentation">
                {r.group && <div className="xs-cmd-group-hd" aria-hidden="true">{r.group}</div>}
                <div className="xs-menu-item" role="option" aria-selected={i === 1}>
                  <r.icon className="xs-ic" />
                  <span className="xs-menu-text">{r.label}</span>
                  {r.source && <span className="xs-cmd-source">{r.source}</span>}
                  {r.keys && (
                    <span className="flex flex-none items-center gap-1" aria-hidden="true">
                      {r.keys.map((k) => <kbd key={k} className="xs-kbd">{k}</kbd>)}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Specimen>
      <Specimen label="No results">
        <div className="xs-cmd-palette" data-static="" style={{ width: 360 }}>
          <div className="xs-cmd-inputrow">
            <IconSearch aria-hidden="true" />
            <input className="xs-cmd-input h-12" defaultValue="saffron" aria-label="Commands" />
          </div>
          <div className="xs-cmd-list"><p className="xs-cmd-empty" style={{ margin: 0 }}>No commands match.</p></div>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "menu", title: "Menu / Dropdown", group: "Overlays", description: "Icons, shortcuts, label, submenu, separators, checkbox and radio rows, disabled with a hint, danger, highlight and keyboard focus.", variants: 12, Demo: MenuDemo },
  { id: "context-menu", title: "ContextMenu", group: "Overlays", description: "The right-click menu: header, keycaps, a count, a submenu drawn open beside it.", variants: 5, Demo: ContextMenuDemo },
  { id: "popover-tooltip", title: "Popover, Tooltip", group: "Overlays", description: "A popover card with actions, or filling a phone window; tooltips in the toast colours.", variants: 4, Demo: PopoverTooltipDemo },
  { id: "dialog", title: "Dialog / Modal", group: "Overlays", description: "sm, md, lg; with and without the close button; a destructive confirm; a scrolling body.", variants: 6, Demo: DialogDemo, wide: true },
  { id: "drawer", title: "Drawer / Sheet", group: "Overlays", description: "A side panel over the scrim, from the inline-end edge (the left in RTL); header, scrolling body, footer.", variants: 1, Demo: DrawerDemo, wide: true },
  { id: "toast", title: "Toast", group: "Overlays", description: "The inverse card: success with Undo, info, warning, error, progress, working, countdown, stacked.", variants: 10, Demo: ToastDemo },
  { id: "banner", title: "Banner / Callout", group: "Overlays", description: "Bars and callouts in five tones, dismissible, with actions; the welcome tip and the install prompt.", variants: 11, Demo: BannerDemo, wide: true },
  { id: "command", title: "Command palette", group: "Overlays", description: "The palette's input, groups, active row, sources, key hints and the empty state.", variants: 3, Demo: CommandDemo, wide: true },
];
