// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: inputs. Open lists are drawn inline with the same classes as the live ones
// (a static .xs-listbox), so screenshots and the static export show them.
import * as React from "react";
import { Check, ChevronDown, Clock, CloudUpload, Search, AlertCircle, CalendarEvent } from "@/components/icons";
import { Input } from "../../input";
import { Textarea } from "../../textarea";
import { Field } from "../../field";
import { Checkbox, CheckboxField, CheckMark } from "../../checkbox";
import { Switch } from "../../switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../select";
import { SearchableSelect } from "../../searchable-select";
import { Combobox } from "../../combobox";
import { Calendar } from "../../calendar";
import { DatePicker } from "../../date-picker";
import { TimeField, TimePicker } from "../../time-field";
import { SearchField } from "../../search-field";
import { RadioGroup, Radio } from "../../radio-group";
import { Slider } from "../../slider";
import { OtpField } from "../../otp-field";
import { FileDrop } from "../../file-drop";
import { PasswordInput } from "../../password-input";
import { Specimen, Specimens, Pane } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;
const noop = () => {};

// A fixed "today" so the calendar draws the same on every run (4 December 2026).
const TODAY = new Date(2026, 11, 4);
const DECEMBER = new Date(2026, 11, 1);
const fmtDate = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function NativeSelect({ id, children, defaultValue, disabled }: { id?: string; children: React.ReactNode; defaultValue?: string; disabled?: boolean }) {
  return (
    <span className="xs-select-native">
      <select id={id} className="xs-input" defaultValue={defaultValue} disabled={disabled}>
        {children}
      </select>
      <ChevronDown {...ic} />
    </span>
  );
}

/** The mock's side form (.side: New purchase order), for the side-by-side comparison. */
function SideFormDemo() {
  return (
    <aside
      aria-label="New purchase order"
      style={{ background: "var(--xs-c-surface2)", padding: "var(--xs-pad-lg) var(--xs-pad)", borderTop: "1px solid var(--xs-c-border)", maxWidth: 300 }}
      data-gallery="side-form"
    >
      <h3 style={{ fontWeight: 600, fontSize: "calc(var(--xs-fs) + 1px)", margin: "0 0 var(--xs-pad)" }}>New purchase order</h3>
      <Field label="Supplier reference" hint="Shown here in its focused state">
        <Input defaultValue="MAL-Q-2291" data-focus="" />
      </Field>
      <Field label="Deliver to">
        <NativeSelect defaultValue="k">
          <option value="k">Kovalam warehouse</option>
          <option value="v">Vizhinjam store</option>
          <option value="c">Kochi depot</option>
        </NativeSelect>
      </Field>
      <div style={{ margin: "calc(var(--xs-pad) - 2px) 0 12px" }}>
        <CheckboxField label="Attach GST details" defaultChecked />
      </div>
      <Switch label="Notify Priya on delivery" defaultChecked />
    </aside>
  );
}

function TextFieldDemo() {
  return (
    <Pane ground="surface2">
      <Specimens>
        <Specimen label="Rest">
          <Field label="Supplier reference" hint="As printed on the quote">
            <Input defaultValue="MAL-Q-2291" />
          </Field>
        </Specimen>
        <Specimen label="Focus (as drawn for Tab)">
          <Field label="Supplier reference" hint="Shown here in its focused state">
            <Input defaultValue="MAL-Q-2291" data-focus="" />
          </Field>
        </Specimen>
        <Specimen label="Error">
          <Field label="GSTIN" error="GSTIN has 15 characters. This one has 11.">
            <Input defaultValue="32AAACK1234" />
          </Field>
        </Specimen>
        <Specimen label="Disabled · read only">
          <Field label="Invoice number">
            <Input defaultValue="KST/24-25/0187" disabled />
          </Field>
          <Field label="Amount (₹)">
            <Input defaultValue="1,42,380" readOnly inputMode="decimal" />
          </Field>
        </Specimen>
        <Specimen label="Placeholder · optional · required · sizes">
          <Field label="Note" optional="(optional)">
            <Input placeholder="Add a note for the driver" />
          </Field>
          <Field label="Contact phone" required>
            <Input defaultValue="+91 98470 12345" inputMode="tel" />
          </Field>
          <Input size="sm" aria-label="Small" defaultValue="Small" style={{ marginTop: 8 }} />
          <Input size="lg" aria-label="Large" defaultValue="Large" style={{ marginTop: 8 }} />
        </Specimen>
        <Specimen label="Mono (a value read as code: a template, a path)">
          <Field label="File name template" hint="Tokens: {date} {sender} {subject}">
            <Input mono defaultValue="{date}_{sender}_{subject}.eml" />
          </Field>
        </Specimen>
      </Specimens>
    </Pane>
  );
}

function TextareaDemo() {
  return (
    <Specimens>
      <Specimen label="Textarea">
        <Field label="Message to supplier">
          <Textarea defaultValue="Please hold cardamom at ₹2,100/kg for the full 500 kg until 20 December." />
        </Field>
      </Specimen>
      <Specimen label="Textarea · error">
        <Field label="Reason for return" error="Say what was wrong with the delivery.">
          <Textarea placeholder="Damaged sacks, short weight, late…" />
        </Field>
      </Specimen>
      <Specimen label="Native select · disabled">
        <Field label="Deliver to">
          <NativeSelect defaultValue="k">
            <option value="k">Kovalam warehouse</option>
            <option value="v">Vizhinjam store</option>
            <option value="c">Kochi depot</option>
          </NativeSelect>
        </Field>
        <Field label="Branch">
          <NativeSelect defaultValue="k" disabled>
            <option value="k">Kovalam (head office)</option>
          </NativeSelect>
        </Field>
      </Specimen>
    </Specimens>
  );
}

function ChoiceDemo() {
  return (
    <Specimens>
      <Specimen label="Checkbox: checked · unchecked · mixed · disabled · invalid">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <CheckboxField label="Attach GST details" defaultChecked />
          <CheckboxField label="Copy Accounts" />
          <CheckboxField label="Select all items" checked="indeterminate" />
          <CheckboxField label="Signed by supplier" disabled defaultChecked />
          <CheckboxField label="Accept the terms" aria-invalid="true" description="Needed before you can send." />
        </div>
      </Specimen>
      <Specimen label="CheckMark: a row that is the checkbox, in the calendar's colour · hidden">
        <div style={{ display: "flex", flexDirection: "column", gap: 6, width: 220 }}>
          <button type="button" role="checkbox" aria-checked="true" className="xs-sidenav-row">
            <CheckMark checked swatch="#0b8043" swatchOn="#ffffff" />
            <span>Harvest schedule</span>
          </button>
          <button type="button" role="checkbox" aria-checked="false" className="xs-sidenav-row">
            <CheckMark checked={false} swatch="#d50000" swatchOn="#ffffff" />
            <span>Export shipments</span>
          </button>
        </div>
      </Specimen>
      <Specimen label="Switch: on · off · disabled · small">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Switch label="Notify Priya on delivery" defaultChecked />
          <Switch label="Send a copy to me" />
          <Switch label="Managed by your organisation" disabled defaultChecked />
          <Switch label="Compact rows" size="sm" />
        </div>
      </Specimen>
      <Specimen label="Bare checkbox (named by aria-label) · focus">
        <div style={{ display: "flex", gap: 16 }}>
          <Checkbox aria-label="Select row" defaultChecked />
          <Checkbox aria-label="Select row 2" className="xs-gal-focus" />
        </div>
      </Specimen>
    </Specimens>
  );
}

function RadioDemo() {
  const [slot, setSlot] = React.useState("morning");
  return (
    <Specimens>
      <Specimen label="Vertical · hint · a disabled option">
        <RadioGroup label="Payment" defaultValue="bank" hint="Suppliers are paid within 7 days.">
          <Radio value="bank" label="Bank transfer on delivery" />
          <Radio value="upi" label="UPI" />
          <Radio value="cheque" label="Cheque (not accepted)" disabled />
        </RadioGroup>
      </Specimen>
      <Specimen label="Horizontal · error">
        <RadioGroup label="GST rate" orientation="horizontal" error="Choose the rate on the supplier’s invoice." required>
          <Radio value="5" label="5%" />
          <Radio value="12" label="12%" />
          <Radio value="18" label="18%" />
        </RadioGroup>
      </Specimen>
      <Specimen label="Card options (delivery slot)" wide>
        <RadioGroup label="Delivery slot" variant="card" orientation="horizontal" value={slot} onValueChange={setSlot}>
          <Radio value="morning" label="Morning" description="8:00 to 11:00 · ₹0" />
          <Radio value="afternoon" label="Afternoon" description="13:00 to 16:00 · ₹0" />
          <Radio value="express" label="Express" description="Within 2 hours · ₹250" />
          <Radio value="night" label="Night" description="Not offered in Kovalam" disabled />
        </RadioGroup>
      </Specimen>
      <Specimen label="Whole group disabled">
        <RadioGroup label="Warehouse" defaultValue="k" disabled>
          <Radio value="k" label="Kovalam" />
          <Radio value="v" label="Vizhinjam" />
        </RadioGroup>
      </Specimen>
    </Specimens>
  );
}

/** An open list drawn in place (the same classes as the live Select / SearchableSelect list). */
function StaticList({ items, selected, active, search, width = 240, heading, id }: { items: { v: string; l: string; hint?: string; disabled?: boolean }[]; selected: string; active?: string; search?: string; width?: number; heading?: string; id?: string }) {
  return (
    <div className="xs-listbox" data-search={search !== undefined ? "" : undefined} style={{ width, position: "static" }}>
      {search !== undefined ? (
        <div className="xs-listbox-search">
          <Search {...ic} />
          <input aria-label="Search" placeholder="Search…" defaultValue={search} readOnly />
        </div>
      ) : null}
      <ul id={id} role="listbox" aria-label="Options" className="xs-listbox-viewport" style={{ margin: 0, padding: search !== undefined ? 6 : 0, listStyle: "none" }}>
        {heading ? <li role="presentation" className="xs-listbox-label">{heading}</li> : null}
        {items.map((it) => (
          <li
            key={it.v}
            role="option"
            aria-selected={it.v === selected}
            aria-disabled={it.disabled || undefined}
            data-active={it.v === active ? "" : undefined}
            className="xs-option"
          >
            <span className="xs-option-text"><span>{it.l}</span></span>
            {it.hint ? <span className="xs-option-hint">{it.hint}</span> : null}
            <span className="xs-option-check">{it.v === selected ? <Check {...ic} /> : null}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const WAREHOUSES = [
  { v: "k", l: "Kovalam warehouse" },
  { v: "v", l: "Vizhinjam store" },
  { v: "c", l: "Kochi depot" },
  { v: "t", l: "Thrissur (closed)", disabled: true },
];

function SelectDemo() {
  const listId = React.useId();
  return (
    <Specimens>
      <Specimen label="Rest · placeholder">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 240 }}>
          <Field label="Deliver to">
            <Select defaultValue="k">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WAREHOUSES.map((w) => (
                  <SelectItem key={w.v} value={w.v} disabled={w.disabled}>{w.l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Transporter" hint="Picked by the warehouse if left empty">
            <Select>
              <SelectTrigger>
                <SelectValue placeholder="Choose a transporter" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="a">Anand Roadways</SelectItem>
                <SelectItem value="m">Malabar Freight</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
      </Specimen>
      <Specimen label="Open (keyboard on Vizhinjam)">
        <div style={{ width: 240 }}>
          {/* as SelectTrigger renders open: a combobox named by its Field's label, showing the value */}
          <Field label="Deliver to">
            <button type="button" role="combobox" aria-haspopup="listbox" aria-controls={listId} className="xs-input xs-select-trigger" data-state="open" aria-expanded="true">
              <span className="xs-select-value"><span>Kovalam warehouse</span></span>
              <ChevronDown {...ic} />
            </button>
          </Field>
          <div style={{ marginTop: 4 }}>
            <StaticList id={listId} items={WAREHOUSES} selected="k" active="v" width={240} />
          </div>
        </div>
      </Specimen>
      <Specimen label="Error · disabled · compact (pill)">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 240 }}>
          <Field label="Unit" error="Choose the unit on the invoice.">
            <Select>
              <SelectTrigger>
                <SelectValue placeholder="Choose…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="kg">Kilogram</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Currency">
            <Select defaultValue="inr" disabled>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="inr">Indian rupee (₹)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Select defaultValue="date">
            <SelectTrigger variant="pill" aria-label="Sort by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date">Newest first</SelectItem>
              <SelectItem value="amount">Largest amount</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Specimen>
    </Specimens>
  );
}

const SUPPLIERS = [
  { value: "mal", label: "Malabar Spices", hint: "Kochi" },
  { value: "kst", label: "Kovalam Spice Traders", hint: "Kovalam" },
  { value: "idk", label: "Idukki Cardamom Co-op", hint: "Kumily" },
  { value: "wyn", label: "Wayanad Pepper Growers", hint: "Kalpetta" },
];

function SearchableDemo() {
  const [supplier, setSupplier] = React.useState("kst");
  const [combo, setCombo] = React.useState("");
  return (
    <Specimens>
      <Specimen label="SearchableSelect (closed) · Combobox with placeholder · disabled">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 260 }}>
          <Field label="Supplier">
            <SearchableSelect value={supplier} options={SUPPLIERS} onSelect={setSupplier} searchLabel="Search suppliers" noMatchLabel="No supplier matches." />
          </Field>
          <Field label="Copy to">
            <Combobox
              value={combo}
              onValueChange={setCombo}
              options={[
                { value: "priya", label: "Priya Menon", description: "Accounts" },
                { value: "arun", label: "Arun Nair", description: "Warehouse" },
              ]}
              placeholder="Choose a colleague"
              searchPlaceholder="Search people"
              nullable
              nullLabel="Nobody"
            />
          </Field>
          <Field label="Branch">
            <SearchableSelect value="kst" options={SUPPLIERS} onSelect={noop} searchLabel="Search" noMatchLabel="None" disabled />
          </Field>
        </div>
      </Specimen>
      <Specimen label="Open, typed “ka”">
        <StaticList
          search="ka"
          items={[
            { v: "kst", l: "Kovalam Spice Traders", hint: "Kovalam" },
            { v: "wyn", l: "Wayanad Pepper Growers", hint: "Kalpetta" },
          ]}
          selected="kst"
          active="wyn"
          width={280}
        />
      </Specimen>
      <Specimen label="Open, grouped · nothing matches">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <StaticList search="" heading="Recent" items={[{ v: "ist", l: "India Standard Time", hint: "UTC+05:30" }, { v: "gst", l: "Gulf Standard Time", hint: "UTC+04:00" }]} selected="ist" active="ist" width={280} />
          <div className="xs-listbox" data-search="" style={{ width: 280 }}>
            <div className="xs-listbox-search">
              <Search {...ic} />
              <input aria-label="Search" defaultValue="zzz" readOnly />
            </div>
            <div className="xs-listbox-viewport">
              <div className="xs-listbox-empty">No supplier matches.</div>
            </div>
          </div>
        </div>
      </Specimen>
    </Specimens>
  );
}

function CalendarDemo() {
  return (
    <Specimens>
      <Specimen label="Single: today (4 Dec) · chosen (12 Dec) · outside days · Sundays disabled">
        <Pane ground="surface">
          <Calendar mode="single" today={TODAY} defaultMonth={DECEMBER} selected={new Date(2026, 11, 12)} disabled={{ dayOfWeek: [0] }} weekStartsOn={1} />
        </Pane>
      </Specimen>
      <Specimen label="Days with something on them (modifiers marked: 2, 9, 12, 17 Dec)">
        <Pane ground="surface">
          <Calendar
            mode="single"
            today={TODAY}
            defaultMonth={DECEMBER}
            selected={new Date(2026, 11, 12)}
            modifiers={{ marked: [new Date(2026, 11, 2), new Date(2026, 11, 9), new Date(2026, 11, 12), new Date(2026, 11, 17)] }}
            weekStartsOn={1}
          />
        </Pane>
      </Specimen>
      <Specimen label="Range (9 to 15 Dec) · past disabled">
        <Pane ground="surface">
          <Calendar mode="range" today={TODAY} defaultMonth={DECEMBER} selected={{ from: new Date(2026, 11, 9), to: new Date(2026, 11, 15) }} disabled={{ before: TODAY }} weekStartsOn={1} />
        </Pane>
      </Specimen>
      <Specimen label="Small · month and year menus">
        <Pane ground="surface">
          <Calendar mode="single" size="sm" today={TODAY} defaultMonth={DECEMBER} captionLayout="dropdown" startMonth={new Date(2024, 0, 1)} endMonth={new Date(2028, 11, 1)} weekStartsOn={1} />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function DateTimeDemo() {
  const [date, setDate] = React.useState<Date | null>(new Date(2026, 11, 12));
  const [start, setStart] = React.useState("10:30");
  const [end, setEnd] = React.useState("11:15");
  return (
    <Specimens>
      <Specimen label="DatePicker: chosen (clearable) · placeholder · error · disabled">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 260 }}>
          <Field label="Delivery date">
            <DatePicker value={date} onChange={setDate} format={fmtDate} clearable />
          </Field>
          <Field label="Pay by">
            <DatePicker value={null} onChange={noop} format={fmtDate} placeholder="Pick a date" />
          </Field>
          <Field label="Invoice date" error="The invoice date can't be in the future.">
            <DatePicker value={new Date(2026, 11, 30)} onChange={noop} format={fmtDate} />
          </Field>
          <Field label="Order date">
            <DatePicker value={TODAY} onChange={noop} format={fmtDate} disabled />
          </Field>
        </div>
      </Specimen>
      <Specimen label="Date picker open (popover with calendar)">
        <div style={{ width: 300 }}>
          {/* as DatePicker renders open: a button named by its Field's label, showing the date */}
          <Field label="Delivery date">
            <button type="button" aria-haspopup="dialog" className="xs-input xs-select-trigger" data-state="open" aria-expanded="true">
              <span className="xs-select-value"><span>12 Dec 2026</span></span>
              <CalendarEvent {...ic} />
            </button>
          </Field>
          <div className="xs-listbox" style={{ marginTop: 4, padding: 0, width: "fit-content" }}>
            <Calendar mode="single" today={TODAY} defaultMonth={DECEMBER} selected={new Date(2026, 11, 12)} weekStartsOn={1} />
          </div>
        </div>
      </Specimen>
      <Specimen label="TimeField · TimePicker · invalid">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 200 }}>
          <Field label="Starts">
            <TimeField value={start} onChange={setStart} />
          </Field>
          <Field label="Ends" hint="Type a time or pick one">
            <TimePicker value={end} onChange={setEnd} />
          </Field>
          <Field label="Pickup" error="That isn't a time. Try 14:30 or 2:30 pm.">
            <Input defaultValue="half past" aria-invalid="true" />
          </Field>
        </div>
      </Specimen>
      <Specimen label="TimePicker open (11:00 highlighted)">
        <div style={{ width: 200 }}>
          <div className="xs-input-wrap" data-has-trail="">
            <input className="xs-input" data-focus="" defaultValue="11:15" aria-label="Ends" readOnly dir="ltr" />
            <span data-slot="trail">
              <button type="button" className="xs-icon-btn" data-size="sm" aria-label="Show times" aria-expanded="true">
                <Clock {...ic} />
              </button>
            </span>
          </div>
          <div style={{ marginTop: 4 }}>
            <StaticList
              items={["10:00", "10:30", "11:00", "11:30", "12:00"].map((v) => ({ v, l: v }))}
              selected=""
              active="11:00"
              width={200}
            />
          </div>
        </div>
      </Specimen>
    </Specimens>
  );
}

function SearchFieldDemo() {
  return (
    <Specimens>
      <Specimen label="Empty with shortcut · with text (clear button)">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 280 }}>
          <SearchField aria-label="Search invoices" placeholder="Search invoices" shortcut="/" />
          <SearchField aria-label="Search suppliers" defaultValue="cardamom" />
        </div>
      </Specimen>
      <Specimen label="Focus · small · disabled">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 280 }}>
          <SearchField aria-label="Search" defaultValue="Kovalam" data-focus="" />
          <SearchField aria-label="Filter rows" placeholder="Filter rows" size="sm" />
          <SearchField aria-label="Search" placeholder="Search is off while offline" disabled />
        </div>
      </Specimen>
    </Specimens>
  );
}

function SliderDemo() {
  const [discount, setDiscount] = React.useState(12);
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  return (
    <Specimens>
      <Specimen label="Label with value · range ends">
        <div style={{ width: 280 }}>
          <Slider label="Discount" value={discount} onValueChange={setDiscount} min={0} max={30} showValue formatValue={(v) => `${v}%`} showRange />
        </div>
      </Specimen>
      <Specimen label="Step marks · money">
        <div style={{ width: 280 }}>
          <Slider label="Credit limit" defaultValue={150000} min={50000} max={250000} step={50000} marks showValue formatValue={inr} showRange />
        </div>
      </Specimen>
      <Specimen label="In a Field with the value beside · disabled">
        <div style={{ display: "flex", flexDirection: "column", gap: 12, width: 280 }}>
          <Field label="Volume" hint="For the delivery alert">
            <Slider defaultValue={60} showValue />
          </Field>
          <Slider label="Reorder level" defaultValue={40} showValue disabled />
        </div>
      </Specimen>
    </Specimens>
  );
}

function OtpDemo() {
  return (
    <Specimens>
      <Specimen label="Empty · filled (groups of 3)">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Field label="Verification code" hint="Sent to +91 98470 ••••5">
            <OtpField />
          </Field>
          <OtpField aria-label="Code" defaultValue="482913" groupAfter={3} />
        </div>
      </Specimen>
      <Specimen label="Typing (third box focused) · error · disabled">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="xs-otp" aria-hidden="true">
            {["4", "8", "", "", "", ""].map((d, i) => (
              <span key={i} className="xs-otp-box" data-active={i === 2 ? "" : undefined}>{d}</span>
            ))}
          </div>
          <Field label="Code" error="That code has expired. Ask for a new one.">
            <OtpField defaultValue="771204" />
          </Field>
          <OtpField aria-label="Code" length={4} defaultValue="12" disabled />
        </div>
      </Specimen>
    </Specimens>
  );
}

function makeFile(name: string, bytes: number, type: string) {
  try {
    return new File([new Uint8Array(Math.min(bytes, 16))], name, { type });
  } catch {
    return null;
  }
}

function FileDropDemo() {
  const files = React.useMemo(() => {
    const a = makeFile("Quote MAL-Q-2291.pdf", 16, "application/pdf");
    if (a) Object.defineProperty(a, "size", { value: 842_000 });
    const b = makeFile("Cardamom lot 14.jpg", 16, "image/jpeg");
    if (b) Object.defineProperty(b, "size", { value: 2_310_000 });
    return [a, b].filter(Boolean) as File[];
  }, []);
  return (
    <Specimens>
      <Specimen label="Empty (rest)">
        <div style={{ width: 300 }}>
          <Field label="Supplier quote" hint="The signed copy from the supplier">
            <FileDrop accept=".pdf,image/jpeg" maxSize={10 * 1024 * 1024} description="PDF or JPG, up to 10 MB" />
          </Field>
        </div>
      </Specimen>
      <Specimen label="Dragging over · focus">
        <div style={{ display: "flex", flexDirection: "column", gap: 12, width: 300 }}>
          <button type="button" className="xs-filedrop" data-dragging="">
            <CloudUpload {...ic} />
            <strong>Release to add the files</strong>
            <span className="xs-filedrop-hint">PDF or JPG, up to 10 MB</span>
          </button>
          <button type="button" className="xs-filedrop xs-gal-focus">
            <CloudUpload {...ic} />
            <strong>Drop files here</strong>
            <span className="xs-filedrop-hint">or choose them from your device</span>
          </button>
        </div>
      </Specimen>
      <Specimen label="Files chosen · a file turned away">
        <div style={{ width: 320 }}>
          <FileDrop multiple defaultFiles={files} description="Up to 5 files" />
          <ul className="xs-filedrop-errors" role="presentation">
            <li className="xs-error"><AlertCircle {...ic} /><span>Stock photos.zip is 48 MB. Files can be up to 10 MB.</span></li>
          </ul>
        </div>
      </Specimen>
      <Specimen label="Picker filter only (filterOnly: the screen checks the file)">
        <div style={{ width: 300 }}>
          <FileDrop accept=".ics,.ical" filterOnly hideList title="Choose a calendar file" description=".ics or .ical, checked when it is read" />
        </div>
      </Specimen>
      <Specimen label="Disabled">
        <div style={{ width: 260 }}>
          <FileDrop disabled description="Uploads are off for this order" />
        </div>
      </Specimen>
    </Specimens>
  );
}

/** Every input type in a Field with a hint or an error, to check label + aria-describedby. */
function FieldCompositionDemo() {
  return (
    <Pane ground="surface">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: "14px 20px" }}>
        <Field label="Text" hint="Hint read with the field"><Input defaultValue="Kovalam" /></Field>
        <Field label="Textarea" error="Error read with the field"><Textarea defaultValue="Short" /></Field>
        <Field label="Native select" hint="Hint"><NativeSelect defaultValue="a"><option value="a">Kovalam</option></NativeSelect></Field>
        <Field label="Select" hint="The trigger gets the id and hint">
          <Select defaultValue="a"><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="a">Kovalam</SelectItem></SelectContent></Select>
        </Field>
        <Field label="Searchable select" hint="Hint"><SearchableSelect value="kst" options={SUPPLIERS} onSelect={noop} searchLabel="Search" noMatchLabel="None" /></Field>
        <Field label="Combobox" error="Choose someone"><Combobox value="" onValueChange={noop} options={[{ value: "p", label: "Priya Menon" }]} /></Field>
        <Field label="Search" hint="Hint"><SearchField defaultValue="" placeholder="Search" /></Field>
        <Field label="Date" hint="Hint"><DatePicker value={TODAY} onChange={noop} format={fmtDate} /></Field>
        <Field label="Time" hint="Hint"><TimePicker value="09:30" onChange={noop} /></Field>
        <Field label="Slider" hint="Hint"><Slider defaultValue={30} showValue /></Field>
        <Field label="Code" hint="Hint"><OtpField length={4} /></Field>
        <Field label="File" error="Add the signed quote"><FileDrop /></Field>
        <Field label="Password" hint="The eye shows or hides it"><PasswordInput defaultValue="cardamom-8mm" showLabel="Show password" hideLabel="Hide password" autoComplete="off" /></Field>
        <Field label="Public key" hint="A value read as code: mono"><Textarea mono rows={2} defaultValue={"-----BEGIN PGP PUBLIC KEY BLOCK-----\nmQINBGV0c2EBEAC4"} /></Field>
        <Field label="New password" error="Use at least 8 characters"><PasswordInput defaultValue="short" showLabel="Show password" hideLabel="Hide password" autoComplete="off" /></Field>
      </div>
    </Pane>
  );
}

export const sections: GallerySection[] = [
  { id: "side-form", title: "Side form (mock .side)", group: "Inputs", description: "The mock's New purchase order panel: focused field, select, checkbox, switch.", variants: 4, Demo: SideFormDemo },
  { id: "text-field", title: "TextField, Field", group: "Inputs", description: "Label, hint, error, optional, required; rest, focus, error, disabled, read-only; three sizes.", variants: 10, Demo: TextFieldDemo },
  { id: "textarea", title: "Textarea, native Select", group: "Inputs", description: "Rest, error, disabled.", variants: 4, Demo: TextareaDemo },
  { id: "choice", title: "Checkbox, Switch", group: "Inputs", description: "Native-backed controls: keyboard and forms work without script; CheckMark for a row that is the checkbox.", variants: 12, Demo: ChoiceDemo },
  { id: "radio-group", title: "RadioGroup, Radio", group: "Inputs", description: "Fieldset and legend, arrow keys, vertical, horizontal, card options, hint, error, disabled.", variants: 7, Demo: RadioDemo },
  { id: "select", title: "Select", group: "Inputs", description: "Field trigger (an underline in Crisp Grid), menu-surface list with a check on the chosen item; placeholder, open, error, disabled, compact.", variants: 7, Demo: SelectDemo },
  { id: "searchable-select", title: "SearchableSelect, Combobox", group: "Inputs", description: "One implementation: a field that opens a list with a search box; groups, hints, nothing matches, disabled.", variants: 6, Demo: SearchableDemo },
  { id: "calendar", title: "Calendar", group: "Inputs", description: "Today, chosen day on the on colour, range in the selection tint, outside and disabled days, marked days, month menus, two sizes.", variants: 9, Demo: CalendarDemo, wide: true },
  { id: "date-time", title: "DatePicker, TimeField, TimePicker", group: "Inputs", description: "Chosen, placeholder, error, disabled, clearable; typed time with a list of times in the 12- or 24-hour setting.", variants: 9, Demo: DateTimeDemo, wide: true },
  { id: "search-field", title: "SearchField", group: "Inputs", description: "Magnifier, clear button, shortcut hint, Escape clears; focus, small, disabled.", variants: 5, Demo: SearchFieldDemo },
  { id: "slider", title: "Slider", group: "Inputs", description: "Native range with the filled track, value output, min and max, step marks, disabled.", variants: 5, Demo: SliderDemo },
  { id: "otp-field", title: "OtpField", group: "Inputs", description: "One input under N boxes: paste, one-time-code autofill, auto-advance, Backspace; groups, error, disabled.", variants: 5, Demo: OtpDemo },
  { id: "file-drop", title: "FileDrop", group: "Inputs", description: "Drop zone button, drag-over, type and size checks with a message, file list with sizes and remove; a picker filter only.", variants: 6, Demo: FileDropDemo },
  { id: "field-composition", title: "Field with every input", group: "Inputs", description: "Each control named by the Field label, its hint or error tied with aria-describedby.", variants: 15, Demo: FieldCompositionDemo, wide: true },
];

