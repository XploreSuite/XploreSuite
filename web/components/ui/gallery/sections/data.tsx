// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: data display (list rows and header, table, pills and tags, chips, avatar, stat card,
// skeleton, progress and spinner, key-value list, tree, card, empty state, separator / scroll / collapsible).
"use client";

import * as React from "react";
import {
  Archive as IconArchive,
  FileText as IconFile,
  Folder as IconFolder,
  Inbox as IconInbox,
  Paperclip as IconPaperclip,
  Send as IconSend,
  Star as IconStar,
  ShieldAlert as IconShield,
  Users as IconUsers,
  Search as IconSearch,
} from "@/components/icons";
import { AvatarFace, avatarColor, avatarInitials } from "../../avatar";
import { Badge } from "../../badge";
import { Button } from "../../button";
import { Card, CardButton, CardContent, CardDescription, CardFooter, CardHeader, CardLink, CardTitle } from "../../card";
import { Chip, ChipGroup } from "../../chip";
import { Collapsible, CollapsibleContent, DisclosureTrigger } from "../../collapsible";
import { EmptyState } from "../../empty-state";
import { KeyValueList } from "../../key-value";
import { ListHeader, ListRow, ListRows } from "../../list-row";
import { CircularProgress, Progress } from "../../progress";
import { ScrollArea } from "../../scroll-area";
import { Separator } from "../../separator";
import { Skeleton, SkeletonGroup, SkeletonRows, SkeletonText } from "../../skeleton";
import { PaneSpinner, Spinner } from "../../spinner";
import { Sparkline, StatCard } from "../../stat-card";
import { Count, StatusPill, Tag } from "../../status-pill";
import { Table, type TableColumn } from "../../table";
import { Tree, type TreeNode } from "../../tree";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

/* The mock's five messages (brand/style-options/src/build.mjs msgs) */
const MSGS = [
  { id: "m1", from: "Rajesh Pillai, Malabar Estates", time: "10:42", subj: "Quote: 500 kg green cardamom, 8 mm bold", snip: "Revised rates for the December lot, freight to Kovalam included." },
  { id: "m2", from: "Anil Kumar (Accounts)", time: "09:15", subj: "GST invoice KST/24-25/0187", snip: "Invoice for ₹1,42,380 including 5% GST is attached.", unread: true, attach: true },
  { id: "m3", from: "Sea Breeze Resort Kitchen", time: "Yesterday", subj: "Order: 25 kg cardamom, 10 kg pepper", snip: "Please deliver by Saturday morning, same rates as last month.", unread: true },
  { id: "m4", from: "Priya Menon", time: "Yesterday", subj: "Team lunch on Friday at 1:00", snip: "Table for 9 booked near the lighthouse. Tell me if you are vegetarian." },
  { id: "m5", from: "DMARC reports", time: "Mon", subj: "DMARC report for kovalamspice.example", snip: "1,248 messages checked, 100% aligned (SPF and DKIM)." },
];

function MailList({ withMeta }: { withMeta?: boolean }) {
  const [sel, setSel] = React.useState("m1");
  return (
    <div style={{ background: "var(--xs-c-surface)", width: 300 }}>
      <ListHeader title="Inbox" count={12} countLabel="12 messages" onFilter={() => {}} />
      <ListRows mode="buttons" label="Messages">
        {MSGS.map((m) => (
          <ListRow
            key={m.id}
            from={m.from}
            time={m.time}
            subject={m.subj}
            snippet={m.snip}
            unread={m.unread}
            selected={sel === m.id}
            meta={withMeta && m.attach ? <IconPaperclip {...ic} /> : undefined}
            onSelect={() => setSel(m.id)}
          />
        ))}
      </ListRows>
    </div>
  );
}

function ListDemo() {
  return (
    <Specimens>
      <Specimen label="List header + rows (first selected, two unread), as in the mock">
        <MailList />
      </Specimen>
    </Specimens>
  );
}

function RowStatesDemo() {
  const [sel, setSel] = React.useState("c2");
  const people = [
    { id: "c1", name: "Rajesh Pillai", email: "rajesh@malabarestates.example", role: "Supplier, Malabar Estates", time: "Today" },
    { id: "c2", name: "Priya Menon", email: "priya@kovalamspice.example", role: "Operations", time: "Mon" },
    { id: "c3", name: "Anil Kumar", email: "anil@kovalamspice.example", role: "Accounts", time: "2 Dec" },
  ];
  return (
    <Specimens>
      <Specimen label="Listbox (options, aria-selected), leading avatar">
        <div style={{ background: "var(--xs-c-surface)", width: 340, border: "1px solid var(--xs-c-border)" }}>
          <ListRows mode="listbox" label="Contacts" style={{ paddingTop: "var(--xs-list-inset)" }}>
            {people.map((p) => (
              <ListRow
                key={p.id}
                leading={<AvatarFace size="sm" tone="person" color={avatarColor(p.name, p.email)} initials={avatarInitials(p.name, p.email)} />}
                from={p.name}
                time={p.time}
                subject={p.role}
                selected={sel === p.id}
                onSelect={() => setSel(p.id)}
              />
            ))}
          </ListRows>
        </div>
      </Specimen>
      <Specimen label="Hover · keyboard focus · disabled · with attachment">
        <div style={{ background: "var(--xs-c-surface)", width: 340, border: "1px solid var(--xs-c-border)" }}>
          <ListRows mode="buttons" label="States" style={{ paddingTop: "var(--xs-list-inset)" }}>
            <ListRow from="Sea Breeze Resort Kitchen" time="Yesterday" subject="Order: 25 kg cardamom" snippet="Hover" style={{ background: "var(--xs-c-hover)" }} />
            <ListRow from="Priya Menon" time="Yesterday" subject="Team lunch on Friday" snippet="Keyboard focus" className="xs-gal-focus" style={{ outlineOffset: -2 }} />
            <ListRow from="Archived sender" time="Mon" subject="Older conversation" snippet="Disabled" disabled />
            <ListRow from="Anil Kumar (Accounts)" time="09:15" subject="GST invoice KST/24-25/0187" snippet="Invoice attached." unread meta={<IconPaperclip {...ic} />} />
          </ListRows>
        </div>
      </Specimen>
      <Specimen label="No dot column (dot={false}): a group's members, lined up with the text above">
        <div style={{ background: "var(--xs-c-surface)", width: 340, border: "1px solid var(--xs-c-border)", padding: "8px 0" }}>
          <p style={{ margin: "0 10px 6px", color: "var(--xs-c-muted)" }}>Members</p>
          <ListRows mode="buttons" label="Members">
            {people.slice(0, 2).map((p) => (
              <ListRow
                key={p.id}
                dot={false}
                leading={<AvatarFace size="sm" tone="person" color={avatarColor(p.name, p.email)} initials={avatarInitials(p.name, p.email)} />}
                from={p.name}
                snippet={p.email}
              />
            ))}
          </ListRows>
        </div>
      </Specimen>
      <Specimen label="Loading list (skeleton rows)">
        <div style={{ background: "var(--xs-c-surface)", width: 340, border: "1px solid var(--xs-c-border)" }}>
          <SkeletonRows rows={3} label="Loading messages" />
        </div>
      </Specimen>
    </Specimens>
  );
}

/* The mock's quote table */
interface Line {
  item: string;
  qty: number;
  rate: number;
  amount: number;
  status: "ok" | "warn" | "bad";
  statusText: string;
}
const LINES: Line[] = [
  { item: "Green cardamom 8 mm", qty: 500, rate: 2180, amount: 1090000, status: "ok", statusText: "In stock" },
  { item: "Black pepper 550 GL", qty: 200, rate: 640, amount: 128000, status: "warn", statusText: "Price up 4%" },
  { item: "Cloves", qty: 50, rate: 1120, amount: 56000, status: "bad", statusText: "Short 20 kg" },
];
const inr = (n: number) => n.toLocaleString("en-IN");
const COLUMNS: TableColumn<Line>[] = [
  { key: "item", header: "Item" },
  { key: "qty", header: "Qty (kg)", numeric: true, cell: (r) => inr(r.qty) },
  { key: "rate", header: "Rate (₹/kg)", numeric: true, cell: (r) => inr(r.rate) },
  { key: "amount", header: "Amount (₹)", numeric: true, cell: (r) => inr(r.amount) },
  { key: "status", header: "Status", cell: (r) => <StatusPill tone={r.status}>{r.statusText}</StatusPill> },
];
const SORT_COLUMNS: TableColumn<Line>[] = COLUMNS.map((c) => (c.key === "status" ? c : { ...c, sortable: true }));

function TableDemo() {
  return (
    <Specimens>
      <Specimen label="Quote table, as in the mock" wide>
        <div style={{ width: 538 }}>
          <Table caption="Quote lines" captionHidden columns={COLUMNS} rows={LINES} rowKey={(r) => r.item} />
        </div>
      </Specimen>
      <Specimen label="Sortable (by amount, descending) · selectable (one row selected) · row click" wide>
        <div style={{ maxWidth: 700 }}>
          <Table
            caption="Quote lines"
            captionHidden
            columns={SORT_COLUMNS}
            rows={LINES}
            rowKey={(r) => r.item}
            defaultSort={{ key: "amount", direction: "descending" }}
            selectable
            defaultSelected={["Black pepper 550 GL"]}
            selectRowLabel={(r) => `Select ${r.item}`}
            onRowClick={() => {}}
          />
        </div>
      </Specimen>
      <Specimen label="Loading">
        <div style={{ width: 420 }}>
          <Table caption="Invoices" captionHidden columns={COLUMNS.slice(0, 3)} rows={[]} rowKey={(r) => r.item} loading />
        </div>
      </Specimen>
      <Specimen label="Empty">
        <div style={{ width: 420 }}>
          <Table caption="Invoices" captionHidden columns={COLUMNS.slice(0, 3)} rows={[]} rowKey={(r) => r.item} empty="No invoices yet. Invoices you receive by email appear here." />
        </div>
      </Specimen>
      <Specimen label="Sticky header in a scrolling frame">
        <div style={{ width: 420 }}>
          <Table
            caption="Stock"
            columns={COLUMNS.slice(0, 2)}
            rows={[...LINES, ...LINES.map((l) => ({ ...l, item: `${l.item}, Kochi depot` })), ...LINES.map((l) => ({ ...l, item: `${l.item}, Vizhinjam` }))]}
            rowKey={(r) => r.item}
            stickyHeader
            maxHeight={170}
          />
        </div>
      </Specimen>
    </Specimens>
  );
}

function PillsDemo() {
  return (
    <Specimens>
      <Specimen label="Status pills (ok · warn · bad · info · neutral)">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <StatusPill tone="ok">In stock</StatusPill>
          <StatusPill tone="warn">Price up 4%</StatusPill>
          <StatusPill tone="bad">Short 20 kg</StatusPill>
          <StatusPill tone="info">Awaiting reply</StatusPill>
          <StatusPill tone="neutral">Draft</StatusPill>
        </div>
      </Specimen>
      <Specimen label="Tag · count · badge (no dot)">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Tag>Supplier</Tag>
          <Tag icon={<IconStar {...ic} />}>Priority</Tag>
          <Count value={12} label="12 unread" />
          <Count value={1500} />
          <Badge variant="success">Paid</Badge>
          <Badge variant="outline">GST 5%</Badge>
        </div>
      </Specimen>
    </Specimens>
  );
}

function ChipsDemo() {
  const [on, setOn] = React.useState<Record<string, boolean>>({ unread: true, attach: false, flagged: false });
  const [people, setPeople] = React.useState(["Priya Menon", "Anil Kumar", "Rajesh Pillai"]);
  return (
    <Specimens>
      <Specimen label="Filter chips (aria-pressed: Unread on)">
        <ChipGroup label="Filters">
          <Chip selected={on.unread} onSelectedChange={(v) => setOn({ ...on, unread: v })}>Unread</Chip>
          <Chip selected={on.attach} onSelectedChange={(v) => setOn({ ...on, attach: v })} icon={<IconPaperclip {...ic} />}>Has attachment</Chip>
          <Chip selected={on.flagged} onSelectedChange={(v) => setOn({ ...on, flagged: v })} disabled>Flagged</Chip>
        </ChipGroup>
      </Specimen>
      <Specimen label="Removable chips · static">
        <ChipGroup label="Recipients">
          {people.map((p) => (
            <Chip key={p} onRemove={() => setPeople(people.filter((x) => x !== p))}>{p}</Chip>
          ))}
          <Chip icon={<IconFile {...ic} />}>quote-dec.pdf</Chip>
        </ChipGroup>
      </Specimen>
    </Specimens>
  );
}

function AvatarDemo() {
  const people = [
    ["Rajesh Pillai", "rajesh@malabarestates.example"],
    ["Priya Menon", "priya@kovalamspice.example"],
    ["Anil Kumar", "anil@kovalamspice.example"],
    ["Sea Breeze Resort", "kitchen@seabreeze.example"],
  ];
  return (
    <Specimens>
      <Specimen label="Top bar (theme avatar colours, 30px), as in the mock">
        <AvatarFace size="top" tone="theme" initials="AN" role="img" aria-label="Anitha Nair" />
      </Specimen>
      <Specimen label="Sizes xs · sm · md · lg · xl (theme)">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {(["xs", "sm", "md", "lg", "xl"] as const).map((s) => (
            <AvatarFace key={s} size={s} tone="theme" initials="AN" />
          ))}
        </div>
      </Specimen>
      <Specimen label="People (each in their own colour) · sender warning">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {people.map(([n, e]) => (
            <AvatarFace key={e} size="md" tone="person" color={avatarColor(n, e)} initials={avatarInitials(n, e)} title={n} />
          ))}
          <AvatarFace size="md" tone="warning" title="Sender check failed" glyph={<IconShield {...ic} />} />
        </div>
      </Specimen>
    </Specimens>
  );
}

function StatDemo() {
  return (
    <Specimens>
      <Specimen label="Up is good · up is bad · flat" wide>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(200px, 1fr))", gap: 12, maxWidth: 760 }}>
          <StatCard
            label="Sales this month"
            value="₹14,82,300"
            delta={{ value: "+12.4%", direction: "up", note: "vs November", label: "up 12.4% on November" }}
            sparkline={<Sparkline values={[8, 9, 7, 10, 11, 10, 13, 12, 14]} label="Sales, last 9 weeks, rising" />}
          />
          <StatCard
            label="Overdue invoices"
            value="7"
            delta={{ value: "+2", direction: "up", upIsGood: false, note: "since Monday" }}
            sparkline={<Sparkline values={[3, 4, 4, 5, 5, 6, 7]} />}
          />
          <StatCard label="Messages checked (DMARC)" value="1,248" delta={{ value: "0%", direction: "flat", note: "failures" }} />
        </div>
      </Specimen>
    </Specimens>
  );
}

function SkeletonDemo() {
  return (
    <Specimens>
      <Specimen label="Reading pane (the mock's .skel)">
        <Pane style={{ width: 360 }}>
          <SkeletonText label="Loading message" />
        </Pane>
      </Specimen>
      <Specimen label="Shapes: avatar · line · block">
        <Pane style={{ width: 260 }}>
          <SkeletonGroup>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <Skeleton shape="avatar" />
              <Skeleton style={{ width: "60%" }} />
            </div>
            <Skeleton shape="block" />
          </SkeletonGroup>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function ProgressDemo() {
  return (
    <Specimens>
      <Specimen label="Linear: determinate with label · tones · indeterminate · sizes">
        <div style={{ display: "grid", gap: 14, width: 320 }}>
          <Progress label="Uploading quote-dec.pdf" showLabel value={62} />
          <Progress label="Storage used" showLabel value={9.1} max={10} valueText="9.1 of 10 GB" tone="warn" />
          <Progress label="Import failed at" value={35} tone="bad" size="sm" />
          <Progress label="Checking messages" indeterminate />
          <Progress label="Synced" value={100} tone="ok" size="lg" />
        </div>
      </Specimen>
      <Specimen label="Circular · spinner sm · md · lg · in a button">
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <CircularProgress label="Mailbox quota" value={72} showValue />
          <CircularProgress label="Sync" value={30} size={24} />
          <Spinner size="sm" label="Loading" />
          <Spinner size="md" />
          <Spinner size="lg" tone="primary" />
          <Button loading>Saving</Button>
        </div>
      </Specimen>
      <Specimen label="Pane spinner">
        <Pane style={{ width: 220, height: 110, padding: 0 }}>
          <PaneSpinner label="Loading folders" />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function KeyValueDemo() {
  return (
    <Specimens>
      <Specimen label="Grid with dividers">
        <Pane style={{ width: 360 }}>
          <KeyValueList
            dividers
            items={[
              { label: "Invoice", value: "KST/24-25/0187" },
              { label: "Amount", value: "₹1,42,380", numeric: true },
              { label: "GST", value: "5% (₹6,780)", numeric: true },
              { label: "Received", value: "09:15 IST", numeric: true },
            ]}
          />
        </Pane>
      </Specimen>
      <Specimen label="Stacked (narrow pane)">
        <Pane style={{ width: 220 }}>
          <KeyValueList
            layout="stacked"
            items={[
              { label: "Supplier", value: "Malabar Estates" },
              { label: "Deliver to", value: "Kovalam warehouse" },
            ]}
          />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

const FOLDERS: TreeNode[] = [
  { id: "inbox", label: "Inbox", icon: <IconInbox {...ic} />, count: 12, countStrong: true, countLabel: "unread" },
  {
    id: "suppliers",
    label: "Suppliers",
    icon: <IconFolder {...ic} />,
    count: 3,
    countStrong: true,
    countLabel: "unread",
    children: [
      { id: "malabar", label: "Malabar Estates", icon: <IconFolder {...ic} />, count: 2, countStrong: true, countLabel: "unread" },
      { id: "idukki", label: "Idukki Growers", icon: <IconFolder {...ic} /> },
    ],
  },
  { id: "customers", label: "Customers", icon: <IconUsers {...ic} />, children: [{ id: "seabreeze", label: "Sea Breeze Resort", icon: <IconFolder {...ic} /> }] },
  { id: "sent", label: "Sent", icon: <IconSend {...ic} /> },
  { id: "archive", label: "Archive", icon: <IconArchive {...ic} />, count: 1204, countLabel: "messages" },
];

function TreeDemo() {
  const [sel, setSel] = React.useState("malabar");
  return (
    <Specimens>
      <Specimen label="Folders (Suppliers open, Malabar Estates selected)">
        <Pane style={{ width: 260, padding: 6 }}>
          <Tree label="Folders" items={FOLDERS} selectedId={sel} onSelect={(id) => setSel(id)} defaultExpanded={["suppliers"]} />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function CardDemo() {
  return (
    <Specimens>
      <Specimen label="Header · content · footer">
        <Card style={{ width: 300 }}>
          <CardHeader>
            <CardTitle as="h3">Purchase order PO-0412</CardTitle>
            <CardDescription>Malabar Estates · drafted 10:42 IST</CardDescription>
          </CardHeader>
          <CardContent>
            <KeyValueList items={[{ label: "Total", value: "₹12,74,000", numeric: true }, { label: "Due", value: "15 Dec" }]} />
          </CardContent>
          <CardFooter>
            <Button size="sm" variant="primary">Send to supplier</Button>
            <Button size="sm" variant="quiet">Edit</Button>
          </CardFooter>
        </Card>
      </Specimen>
      <Specimen label="Interactive (a link) · hover · selected · sunken">
        <div style={{ display: "grid", gap: 10, width: 260 }}>
          <Card interactive>
            <CardHeader>
              <CardTitle><CardLink href="#spice-tracker">Spice price tracker</CardLink></CardTitle>
              <CardDescription>Sheets · edited yesterday</CardDescription>
            </CardHeader>
          </Card>
          <Card interactive style={{ borderColor: "var(--xs-c-ctrl)", boxShadow: "var(--xs-shadow-pop)" }}>
            <CardHeader>
              <CardTitle>Hover</CardTitle>
            </CardHeader>
          </Card>
          <Card interactive selected aria-current="true">
            <CardHeader>
              <CardTitle>Selected plan</CardTitle>
            </CardHeader>
          </Card>
          <Card ground="sunken">
            <CardContent>Sunken card on a surface</CardContent>
          </Card>
          <CardButton>
            <CardHeader>
              <CardTitle>Low vision</CardTitle>
              <CardDescription>A card that is one action: bigger text, a thicker focus outline</CardDescription>
            </CardHeader>
          </CardButton>
        </div>
      </Specimen>
    </Specimens>
  );
}

function EmptyDemo() {
  return (
    <Specimens>
      <Specimen label="Pane">
        <Pane style={{ width: 380, padding: 0 }}>
          <EmptyState
            icon={IconInbox}
            title="Your inbox is empty"
            description="New mail appears here."
          />
        </Pane>
      </Specimen>
      <Specimen label="With its one action · compact (no results)">
        <div style={{ display: "grid", gap: 10, width: 380 }}>
          <Pane style={{ padding: 0 }}>
            <EmptyState
              compact
              icon={IconFile}
              title="No invoices yet"
              description="Invoices you receive by email appear here."
              actions={<Button size="sm" variant="primary">Upload an invoice</Button>}
            />
          </Pane>
          <Pane style={{ padding: 0 }}>
            <EmptyState compact icon={IconSearch} title="No messages match" description="Try fewer words, or search all folders." />
          </Pane>
        </div>
      </Specimen>
    </Specimens>
  );
}

function MiscDemo() {
  const [open, setOpen] = React.useState(true);
  return (
    <Specimens>
      <Specimen label="Separator (border · row line · vertical)">
        <div style={{ width: 240, display: "grid", gap: 10 }}>
          <span>Inbox</span>
          <Separator />
          <span>Sent</span>
          <Separator tone="row" />
          <div style={{ display: "flex", gap: 10, height: 20, alignItems: "center" }}>
            <span>Reply</span>
            <Separator orientation="vertical" />
            <span>Forward</span>
          </div>
        </div>
      </Specimen>
      <Specimen label="Scroll area (themed thumb)">
        <ScrollArea style={{ height: 120, width: 240, border: "1px solid var(--xs-c-border)", borderRadius: "var(--xs-r-card)" }} type="always" viewportTabIndex={0} aria-label="Delivery notes">
          <div style={{ padding: 10 }}>
            {Array.from({ length: 10 }, (_, i) => (
              <p key={i} style={{ margin: "0 0 6px" }}>Delivery {i + 1}: Kovalam warehouse</p>
            ))}
          </div>
        </ScrollArea>
      </Specimen>
      <Specimen label="Collapsible (open)">
        <Collapsible open={open} onOpenChange={setOpen} style={{ width: 260 }}>
          <DisclosureTrigger>Delivery details</DisclosureTrigger>
          <CollapsibleContent>
            <p style={{ margin: "8px 0 0", color: "var(--xs-c-muted)" }}>Truck booked for Saturday, 07:30 IST, Kovalam warehouse.</p>
          </CollapsibleContent>
        </Collapsible>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "list", title: "ListHeader, ListRow", group: "Data", description: "The mail list: title with count and filter; rows with unread dot, bold unread, muted snippet, tabular time, selected fill.", variants: 5, Demo: ListDemo },
  { id: "list-states", title: "ListRow modes and states", group: "Data", description: "Listbox options with avatars; hover, focus, disabled, attachment; no dot column; loading rows.", variants: 7, Demo: RowStatesDemo, wide: true },
  { id: "table", title: "Table", group: "Data", description: "Bordered frame, soft header, tabular end-aligned numbers; sortable, selectable, loading, empty, sticky header.", variants: 7, Demo: TableDemo, wide: true },
  { id: "status-pill", title: "StatusPill, Tag, Count, Badge", group: "Data", description: "Status always in a word; outline tags for categories; counts on the selection tint.", variants: 11, Demo: PillsDemo },
  { id: "chip", title: "Chip", group: "Data", description: "Filter chips (aria-pressed), removable chips with a named ×, static chips, disabled.", variants: 5, Demo: ChipsDemo },
  { id: "avatar", title: "Avatar", group: "Data", description: "Theme avatar (top bar), six sizes, a person's own colour, the sender-warning tint.", variants: 12, Demo: AvatarDemo },
  { id: "stat-card", title: "StatCard, Sparkline", group: "Data", description: "Dashboard metric: label, tabular value, delta in the status colour with an arrow, sparkline.", variants: 3, Demo: StatDemo, wide: true },
  { id: "skeleton", title: "Skeleton", group: "Data", description: "Shimmer placeholders (static under reduced motion): reading pane, shapes, list rows.", variants: 5, Demo: SkeletonDemo },
  { id: "progress", title: "Progress, Spinner", group: "Data", description: "Linear determinate / indeterminate in four tones and three sizes, circular, spinners.", variants: 12, Demo: ProgressDemo },
  { id: "key-value", title: "KeyValueList", group: "Data", description: "Description list: muted label, value, tabular numbers; grid or stacked.", variants: 2, Demo: KeyValueDemo },
  { id: "tree", title: "Tree", group: "Data", description: "Folders with expand and collapse, counts, ARIA tree with arrow keys and type-ahead.", variants: 4, Demo: TreeDemo },
  { id: "card", title: "Card", group: "Data", description: "Surface with header, content, footer; interactive (link), hover, selected, sunken; CardButton (the card is one action).", variants: 6, Demo: CardDemo },
  { id: "empty-state", title: "EmptyState", group: "Data", description: "Icon in a soft tile, title, one line, one action, in the brand voice.", variants: 3, Demo: EmptyDemo },
  { id: "data-misc", title: "Separator, ScrollArea, Collapsible", group: "Data", description: "Rules, a themed scroll region, a disclosure.", variants: 5, Demo: MiscDemo },
];
