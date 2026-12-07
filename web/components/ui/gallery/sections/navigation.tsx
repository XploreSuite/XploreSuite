// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: navigation (Tabs, SegmentedControl, Breadcrumb, Pagination, Stepper, the header-row
// toolbar, Term). The breadcrumb's collapsed levels menu is drawn open inline (MenuPanel).
"use client";
import * as React from "react";
import {
  Calendar as IconCalendar,
  Folder as IconFolder,
  LayoutGrid as IconGrid,
  List as IconList,
  Mail as IconMail,
  Monitor as IconMonitor,
  Moon as IconMoon,
  SlidersHorizontal as IconFilter,
  Sun as IconSun,
  Table as IconTable,
  ChevronRight as IconChevronRight,
  MoreHorizontal as IconMore,
} from "@/components/icons";
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from "../../tabs";
import { SegmentedControl } from "../../segmented-control";
import { Breadcrumb } from "../../breadcrumb";
import { Pagination } from "../../pagination";
import { Stepper } from "../../stepper";
import { ToolbarButton, ToolbarSearch, ToolbarSearchAction } from "../../toolbar";
import { MenuPanel, MenuPanelItem } from "../../dropdown-menu";
import { Specimen, Specimens, Pane } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

function TabsDemo() {
  const [tab, setTab] = React.useState("open");
  return (
    <Specimens>
      <Specimen label="Tabs with counts (selected · hover · disabled)" wide>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList aria-label="Quotes">
            <TabsTrigger value="open">
              Open <TabsCount>4</TabsCount>
            </TabsTrigger>
            <TabsTrigger value="sent">Sent</TabsTrigger>
            <TabsTrigger value="won">
              Won <TabsCount>12</TabsCount>
            </TabsTrigger>
            <TabsTrigger value="archived" disabled>
              Archived
            </TabsTrigger>
          </TabsList>
          <TabsContent value="open">4 quotes wait for a reply. Malabar Estates: ₹1,42,380, sent 10:42 IST.</TabsContent>
          <TabsContent value="sent">Sent quotes.</TabsContent>
          <TabsContent value="won">Won quotes.</TabsContent>
        </Tabs>
      </Specimen>
      <Specimen label="Small, with icons">
        <Tabs defaultValue="mail">
          <TabsList aria-label="Notifications" size="sm">
            <TabsTrigger value="mail">
              <IconMail {...ic} />
              Mail
            </TabsTrigger>
            <TabsTrigger value="calendar">
              <IconCalendar {...ic} />
              Calendar
            </TabsTrigger>
            <TabsTrigger value="files">
              <IconFolder {...ic} />
              Files
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Specimen>
      <Specimen label="Keyboard focus">
        <Tabs defaultValue="a">
          <TabsList aria-label="Focus">
            <TabsTrigger value="a">Details</TabsTrigger>
            <TabsTrigger value="b" className="xs-gal-focus">
              Payments
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Specimen>
      <Specimen label="Vertical (settings panes)">
        <Tabs defaultValue="gst" orientation="vertical">
          <TabsList aria-label="Business">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="gst">GST and invoices</TabsTrigger>
            <TabsTrigger value="bank">Bank accounts</TabsTrigger>
          </TabsList>
          <TabsContent value="gst" style={{ maxWidth: 260 }}>
            GSTIN 32AAKCK4821M1Z6, invoices numbered KS/2026-27/…
          </TabsContent>
        </Tabs>
      </Specimen>
    </Specimens>
  );
}

function SegmentedDemo() {
  const [mode, setMode] = React.useState("system");
  const [view, setView] = React.useState("week");
  const [layout, setLayout] = React.useState("list");
  return (
    <Specimens>
      <Specimen label="Light · Dark · System (icons)">
        <SegmentedControl
          aria-label="Mode"
          value={mode}
          onValueChange={setMode}
          options={[
            { value: "light", label: "Light", icon: <IconSun {...ic} /> },
            { value: "dark", label: "Dark", icon: <IconMoon {...ic} /> },
            { value: "system", label: "System", icon: <IconMonitor {...ic} /> },
          ]}
        />
      </Specimen>
      <Specimen label="Sizes sm · md · lg">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}>
          {(["sm", "md", "lg"] as const).map((size) => (
            <SegmentedControl
              key={size}
              aria-label={`Calendar view (${size})`}
              size={size}
              value={view}
              onValueChange={setView}
              options={[
                { value: "day", label: "Day" },
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
              ]}
            />
          ))}
        </div>
      </Specimen>
      <Specimen label="Icon only · one option disabled">
        <SegmentedControl
          aria-label="Layout"
          value={layout}
          onValueChange={setLayout}
          options={[
            { value: "list", label: "List", icon: <IconList {...ic} />, iconOnly: true },
            { value: "grid", label: "Grid", icon: <IconGrid {...ic} />, iconOnly: true },
            { value: "table", label: "Table", icon: <IconTable {...ic} />, iconOnly: true, disabled: true },
          ]}
        />
      </Specimen>
      <Specimen label="Disabled (set by your organisation)">
        <SegmentedControl
          aria-label="Mode (locked)"
          disabled
          value="light"
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "system", label: "System" },
          ]}
        />
      </Specimen>
      <Specimen label='Full width, sized to the labels (block="fit") · 44px tall on touch' wide>
        <div style={{ maxWidth: 420 }}>
          <SegmentedControl
            aria-label="Kalenderansicht"
            block="fit"
            size="lg"
            defaultValue="woche"
            options={[
              { value: "tag", label: "Tag" },
              { value: "woche", label: "Woche" },
              { value: "monat", label: "Monat" },
              { value: "aufgaben", label: "Aufgaben" },
            ]}
          />
        </div>
      </Specimen>
      <Specimen label="Full width" wide>
        <div style={{ maxWidth: 420 }}>
          <SegmentedControl
            aria-label="Invoice status"
            block
            defaultValue="due"
            options={[
              { value: "all", label: "All" },
              { value: "due", label: "Due" },
              { value: "paid", label: "Paid" },
              { value: "overdue", label: "Overdue" },
            ]}
          />
        </div>
      </Specimen>
      <Specimen label="Two columns: a spatial choice (corners), arrows in reading order">
        <SegmentedControl
          aria-label="Corner"
          size="sm"
          columns={2}
          defaultValue="bottom-right"
          options={[
            { value: "top-left", label: "Top left" },
            { value: "top-right", label: "Top right" },
            { value: "bottom-left", label: "Bottom left" },
            { value: "bottom-right", label: "Bottom right" },
          ]}
        />
      </Specimen>
    </Specimens>
  );
}

const TRAIL = [
  { label: "Files", href: "#files", icon: <IconFolder {...ic} /> },
  { label: "Kovalam Spice Traders", href: "#ks" },
  { label: "Accounts", href: "#accounts" },
  { label: "Invoices", href: "#invoices" },
  { label: "2026-27", href: "#2026" },
  { label: "December", href: "#dec" },
];

function BreadcrumbDemo() {
  return (
    <Specimens>
      <Specimen label="Three levels (last is the current page)" wide>
        <Breadcrumb items={TRAIL.slice(0, 3)} />
      </Specimen>
      <Specimen label="Collapsed middle (six levels, max 4)" wide>
        <Breadcrumb items={TRAIL} />
      </Specimen>
      <Specimen label="The collapsed levels, menu open">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <nav className="xs-crumbs" aria-label="Breadcrumb (menu open)">
            <ol>
              <li className="xs-crumb">
                <a className="xs-crumb-link" href="#files">
                  <IconFolder {...ic} />
                  <span>Files</span>
                </a>
              </li>
              <li className="xs-crumb">
                <span className="xs-crumb-sep" aria-hidden="true">
                  <IconChevronRight {...ic} />
                </span>
                <button type="button" className="xs-crumb-more" data-state="open" aria-label="Show hidden levels" aria-expanded="true">
                  <IconMore {...ic} />
                </button>
              </li>
            </ol>
          </nav>
          <MenuPanel label="Hidden levels" style={{ width: 220 }}>
            <MenuPanelItem highlighted>Kovalam Spice Traders</MenuPanelItem>
            <MenuPanelItem>Accounts</MenuPanelItem>
            <MenuPanelItem>Invoices</MenuPanelItem>
          </MenuPanel>
        </div>
      </Specimen>
      <Specimen label="Long name truncated">
        <Breadcrumb items={[{ label: "Contacts", href: "#c" }, { label: "Malabar Estates Cardamom Growers Cooperative Society", href: "#m" }, { label: "Notes" }]} />
      </Specimen>
    </Specimens>
  );
}

function PaginationDemo() {
  const [page, setPage] = React.useState(3);
  const [size, setSize] = React.useState(50);
  const total = 1248;
  return (
    <Specimens>
      <Specimen label="Range, rows per page, numbers with gaps (page 3 of 25)" wide>
        <Pane>
          <Pagination page={page} pageSize={size} total={total} onPageChange={setPage} pageSizeOptions={[25, 50, 100]} onPageSizeChange={(n) => { setSize(n); setPage(1); }} locale="en-IN" />
        </Pane>
      </Specimen>
      <Specimen label="Middle page (13), both gaps" wide>
        <Pagination page={13} pageSize={50} total={total} onPageChange={() => {}} locale="en-IN" />
      </Specimen>
      <Specimen label="First page (Previous disabled)">
        <Pagination page={1} pageSize={50} total={total} onPageChange={() => {}} locale="en-IN" />
      </Specimen>
      <Specimen label="Compact (phone, dialog)">
        <Pagination page={7} pageSize={50} total={total} onPageChange={() => {}} compact locale="en-IN" />
      </Specimen>
      <Specimen label="Loading the next page · disabled">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Pagination page={2} pageSize={50} total={180} onPageChange={() => {}} busy locale="en-IN" />
          <Pagination page={2} pageSize={50} total={180} onPageChange={() => {}} disabled locale="en-IN" />
        </div>
      </Specimen>
      <Specimen label="Empty">
        <Pagination page={1} pageSize={50} total={0} onPageChange={() => {}} locale="en-IN" />
      </Specimen>
    </Specimens>
  );
}

const SETUP = [
  { title: "Business details", description: "Kovalam Spice Traders" },
  { title: "GST", description: "32AAKCK4821M1Z6" },
  { title: "Mailboxes", description: "orders@, accounts@" },
  { title: "Invite team" },
];

function StepperDemo() {
  const [step, setStep] = React.useState(2);
  return (
    <Specimens>
      <Specimen label="Horizontal: complete · current · upcoming (complete steps can be revisited)" wide>
        <Stepper steps={SETUP} current={step} onStepSelect={setStep} aria-label="Set up XploreSuite" />
      </Specimen>
      <Specimen label="Error on a step" wide>
        <Stepper
          aria-label="Set up (error)"
          current={3}
          steps={[SETUP[0], SETUP[1], { title: "Mailboxes", description: "2 addresses are taken", state: "error" }, SETUP[3]]}
        />
      </Specimen>
      <Specimen label="Vertical, with descriptions">
        <Stepper orientation="vertical" current={1} steps={SETUP} aria-label="Set up (vertical)" />
      </Specimen>
      <Specimen label="Vertical small · all complete">
        <Stepper orientation="vertical" size="sm" current={4} steps={SETUP} aria-label="Set up (done)" />
      </Specimen>
    </Specimens>
  );
}

function HeaderToolbarDemo() {
  const [q, setQ] = React.useState("cardamom");
  const [filters, setFilters] = React.useState(true);
  return (
    <Specimens>
      <Specimen label="Header row: search (text, clear, filter on) · buttons (one active)" wide>
        <Pane>
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 420 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
            <ToolbarSearch
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onClear={() => setQ("")}
              clearLabel="Clear search"
              aria-label="Search mail"
              placeholder="Search mail"
              trailing={
                <ToolbarSearchAction aria-label="Filters" active={filters} onClick={() => setFilters((v) => !v)}>
                  <IconFilter {...ic} />
                </ToolbarSearchAction>
              }
            />
            </div>
            <ToolbarButton label="List view" active>
              <IconList {...ic} />
            </ToolbarButton>
            <ToolbarButton label="Grid view">
              <IconGrid {...ic} />
            </ToolbarButton>
          </div>
        </Pane>
      </Specimen>
      <Specimen label="Empty with shortcut key">
        <ToolbarSearch value="" onChange={() => {}} shortcut="/" aria-label="Search contacts" placeholder="Search contacts" />
      </Specimen>
      <Specimen label="Disabled">
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <ToolbarSearch value="" onChange={() => {}} aria-label="Search files" placeholder="Search files" disabled />
          <ToolbarButton label="Grid view" disabled>
            <IconGrid {...ic} />
          </ToolbarButton>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "tabs", title: "Tabs", group: "Navigation", description: "Radix tabs: underline, bar or pill per theme; counts, icons, sizes, vertical, disabled, focus.", variants: 9, Demo: TabsDemo },
  { id: "segmented-control", title: "SegmentedControl", group: "Navigation", description: "One of a few choices, a sliding thumb; radio group with arrow keys; equal or label-sized full width; a grid for spatial choices.", variants: 11, Demo: SegmentedDemo },
  { id: "breadcrumb", title: "Breadcrumb", group: "Navigation", description: "Where a page sits; the middle collapses into a menu; current page marked.", variants: 5, Demo: BreadcrumbDemo },
  { id: "pagination", title: "Pagination", group: "Navigation", description: "Range, rows per page, page numbers with gaps, compact, loading, disabled, empty.", variants: 8, Demo: PaginationDemo },
  { id: "stepper", title: "Stepper", group: "Navigation", description: "Setup wizard steps: complete, current, upcoming, error; horizontal and vertical.", variants: 8, Demo: StepperDemo },
  { id: "header-toolbar", title: "Header toolbar", group: "Navigation", description: "The list headers' search field and icon buttons (Mail, Calendar, Contacts, Files).", variants: 6, Demo: HeaderToolbarDemo },
];
