// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as React from "react";
import {
  ComposeAccount,
  ComposeAttachment,
  ComposeBody,
  ComposeChip,
  ComposeField,
  ComposeInput,
  ComposeSelect,
  ComposeSuggestion,
  ComposeSuggestions,
  ComposeTextButton,
  ComposeUpload,
  ComposeDropOverlay,
} from "../compose";

describe("compose parts", () => {
  it("ComposeInput is a bare field with a size and forwards its ref", () => {
    const ref = React.createRef<HTMLInputElement>();
    render(<ComposeInput ref={ref} aria-label="Subject" size="lg" />);
    const input = screen.getByRole("textbox", { name: "Subject" });
    expect(input).toBe(ref.current);
    expect(input).toHaveClass("xs-compose-input");
    expect(input).toHaveAttribute("data-size", "lg");
    render(<ComposeInput aria-label="To" />);
    expect(screen.getByRole("textbox", { name: "To" })).not.toHaveAttribute("data-size");
  });

  it("ComposeField marks the recipient field, its error and a drag over it", () => {
    const { container, rerender } = render(<ComposeField />);
    const field = container.firstElementChild!;
    expect(field).toHaveAttribute("data-recipient-field", "");
    expect(field).not.toHaveAttribute("data-invalid");
    rerender(<ComposeField invalid dragOver />);
    expect(field).toHaveAttribute("data-invalid", "");
    expect(field).toHaveAttribute("data-dragover", "");
  });

  it("ComposeChip carries tone, editing and dragging, and passes keys through", () => {
    const onKeyDown = vi.fn();
    render(<ComposeChip role="listitem" tabIndex={0} tone="bad" dragging onKeyDown={onKeyDown}>ravi@@kovalam</ComposeChip>);
    const chip = screen.getByRole("listitem");
    expect(chip).toHaveAttribute("data-tone", "bad");
    expect(chip).toHaveAttribute("data-dragging", "");
    expect(chip).not.toHaveAttribute("data-editing");
    fireEvent.keyDown(chip, { key: "Delete" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });

  it("ComposeSuggestions is a named listbox of options; the active one is selected; an action sits outside it", () => {
    const onMouseDown = vi.fn();
    render(
      <>
        <span id="to-label">To</span>
        <ComposeSuggestions
          id="s"
          aria-labelledby="to-label"
          actions={<ComposeSuggestion action muted>Search the directory</ComposeSuggestion>}
        >
          <ComposeSuggestion>Ravi</ComposeSuggestion>
          <ComposeSuggestion active onMouseDown={onMouseDown}>Priya</ComposeSuggestion>
        </ComposeSuggestions>
      </>,
    );
    const list = screen.getByRole("listbox", { name: "To" });
    expect(list).toHaveAttribute("id", "s");
    expect(list.parentElement).toHaveClass("xs-listbox", "xs-compose-suggest");
    const options = within(list).getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute("aria-selected", "false");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.mouseDown(options[1]);
    expect(onMouseDown).toHaveBeenCalled();
    const action = screen.getByRole("button", { name: "Search the directory" });
    expect(list).not.toContainElement(action);
    expect(action).toHaveAttribute("data-muted", "");
  });

  it("ComposeSuggestions with only an action draws no listbox (never a listbox without options)", () => {
    render(
      <ComposeSuggestions aria-label="Suggestions" actions={<ComposeSuggestion action>Search the directory</ComposeSuggestion>}>
        {[]}
      </ComposeSuggestions>,
    );
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Search the directory" })).toBeInTheDocument();
  });

  it("a dragged chip keeps its text at full contrast (no opacity; the theme's text colour)", () => {
    const css = readFileSync(path.resolve(__dirname, "../styles/compose.css"), "utf8");
    const rule = css.match(/\.xs-compose-chip\[data-dragging\]\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).not.toMatch(/opacity/);
    expect(rule![1]).toMatch(/color:\s*var\(--xs-c-text\)/);
  });

  it("ComposeSelect and ComposeBody are native controls", () => {
    const onChange = vi.fn();
    render(
      <>
        <ComposeSelect aria-label="From" value="a" onChange={onChange}>
          <option value="a">A</option>
          <option value="b">B</option>
        </ComposeSelect>
        <ComposeBody aria-label="Message" aria-invalid />
      </>,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "From" }), { target: { value: "b" } });
    expect(onChange).toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveClass("xs-compose-body");
  });

  it("ComposeAccount takes the account's colour as a custom property", () => {
    const { container } = render(<ComposeAccount colour="#ea580c">Work</ComposeAccount>);
    const dot = container.querySelector(".xs-compose-account-dot") as HTMLElement;
    expect(dot.style.getPropertyValue("--xs-compose-dot")).toBe("#ea580c");
    expect(dot).toHaveAttribute("aria-hidden", "true");
  });

  it("ComposeUpload is a named progress bar, known or sweeping", () => {
    const { rerender } = render(
      <ComposeAttachment error>
        <ComposeUpload label="a.pdf" value={40} valueText="40 %" />
      </ComposeAttachment>,
    );
    const bar = screen.getByRole("progressbar", { name: "a.pdf" });
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(bar).not.toHaveAttribute("data-indeterminate");
    expect((bar.firstElementChild as HTMLElement).style.getPropertyValue("--xs-compose-progress")).toBe("40%");
    expect(bar.closest(".xs-compose-attach")).toHaveAttribute("data-error", "");
    rerender(<ComposeAttachment><ComposeUpload label="a.pdf" /></ComposeAttachment>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("data-indeterminate", "");
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  });

  it("ComposeTextButton is a button; the drop overlay shows its words", () => {
    const onClick = vi.fn();
    render(<><ComposeTextButton onClick={onClick}>Quote.pdf</ComposeTextButton><ComposeDropOverlay>Drop files to attach</ComposeDropOverlay></>);
    const button = screen.getByRole("button", { name: "Quote.pdf" });
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalled();
    expect(screen.getByText("Drop files to attach")).toBeInTheDocument();
  });
});
