// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: inputs.
import { Input } from "../../input";
import { Textarea } from "../../textarea";
import { Field } from "../../field";
import { Checkbox, CheckboxField } from "../../checkbox";
import { Switch } from "../../switch";
import { Specimen, Specimens, Pane } from "../demo";
import type { GallerySection } from "../types";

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
        <Specimen label="Placeholder · optional · sizes">
          <Field label="Note" optional="(optional)">
            <Input placeholder="Add a note for the driver" />
          </Field>
          <Input size="sm" aria-label="Small" defaultValue="Small" style={{ marginTop: 8 }} />
          <Input size="lg" aria-label="Large" defaultValue="Large" style={{ marginTop: 8 }} />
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
      <Specimen label="Native select">
        <Field label="Deliver to">
          <span className="xs-select-native">
            <select className="xs-input" defaultValue="k">
              <option value="k">Kovalam warehouse</option>
              <option value="v">Vizhinjam store</option>
              <option value="c">Kochi depot</option>
            </select>
            <svg className="xs-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </span>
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
      <Specimen label="Radio">
        <fieldset className="xs-fieldset">
          <legend className="xs-label">Payment</legend>
          <label className="xs-check"><input type="radio" className="xs-radio" name="g-pay" defaultChecked /><span>Bank transfer on delivery</span></label>
          <label className="xs-check"><input type="radio" className="xs-radio" name="g-pay" /><span>UPI</span></label>
          <label className="xs-check" data-disabled=""><input type="radio" className="xs-radio" name="g-pay" disabled /><span>Cheque (not accepted)</span></label>
        </fieldset>
      </Specimen>
      <Specimen label="Switch: on · off · disabled · small">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Switch label="Notify Priya on delivery" defaultChecked />
          <Switch label="Send a copy to me" />
          <Switch label="Managed by your organisation" disabled defaultChecked />
          <Switch label="Compact rows" size="sm" />
        </div>
      </Specimen>
      <Specimen label="Bare checkbox (named by aria-label)">
        <Checkbox aria-label="Select row" defaultChecked />
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "text-field", title: "TextField, Field", group: "Inputs", description: "Label, hint, error, optional; rest, focus, error, disabled, read-only; three sizes.", variants: 9, Demo: TextFieldDemo },
  { id: "textarea", title: "Textarea, native Select", group: "Inputs", variants: 2, Demo: TextareaDemo },
  { id: "choice", title: "Checkbox, Radio, Switch", group: "Inputs", description: "Native-backed controls: keyboard and forms work without script.", variants: 13, Demo: ChoiceDemo },
];
