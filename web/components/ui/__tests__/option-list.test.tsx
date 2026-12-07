// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as fs from "fs";
import * as path from "path";
import { OptionGroup, OptionList, OptionRow, OptionSeparator } from "../option-list";

function folders(onPick = vi.fn()) {
  render(
    <OptionList label="Move to">
      <OptionGroup label="Recent">
        <OptionRow disabled onClick={() => onPick("inbox")}>Inbox</OptionRow>
        <OptionRow onClick={() => onPick("invoices")}>Invoices</OptionRow>
        <OptionSeparator />
      </OptionGroup>
      <div className="ps-4">
        <OptionRow onClick={() => onPick("suppliers")}>Suppliers</OptionRow>
      </div>
      <OptionRow onClick={() => onPick("spices")}>Spice orders</OptionRow>
    </OptionList>,
  );
  return onPick;
}

describe("OptionList", () => {
  it("is a named listbox of options, one Tab stop on the first usable option", () => {
    folders();
    expect(screen.getByRole("listbox", { name: "Move to" })).toBeInTheDocument();
    const [inbox, invoices, suppliers] = screen.getAllByRole("option");
    expect(inbox).toBeDisabled();
    expect(invoices).toHaveAttribute("tabindex", "0");
    expect(suppliers).toHaveAttribute("tabindex", "-1");
  });

  // axe aria-required-children: a listbox owns only groups and options.
  it("owns only named groups and options; the rule between groups is drawn only", () => {
    folders();
    const listbox = screen.getByRole("listbox", { name: "Move to" });
    const recent = screen.getByRole("group", { name: "Recent" });
    expect(listbox.contains(recent)).toBe(true);
    expect(recent.querySelectorAll('[role="option"]')).toHaveLength(2);
    expect(screen.queryByRole("separator")).toBeNull();
    const rule = listbox.querySelector(".xs-listbox-sep")!;
    expect(rule).toHaveAttribute("aria-hidden", "true");
    expect(rule).not.toHaveAttribute("role");
    const roles = Array.from(listbox.querySelectorAll("[role]")).map((el) => el.getAttribute("role"));
    expect(new Set(roles)).toEqual(new Set(["group", "presentation", "option"]));
  });

  it("moves with the arrows, Home and End, past disabled rows and through wrappers; the focused option is selected", () => {
    folders();
    const invoices = screen.getByRole("option", { name: "Invoices" });
    invoices.focus();
    fireEvent.keyDown(invoices, { key: "ArrowDown" });
    const suppliers = screen.getByRole("option", { name: "Suppliers" });
    expect(suppliers).toHaveFocus();
    expect(suppliers).toHaveAttribute("aria-selected", "true");
    expect(suppliers).toHaveAttribute("tabindex", "0");
    expect(invoices).toHaveAttribute("aria-selected", "false");
    fireEvent.keyDown(suppliers, { key: "End" });
    expect(screen.getByRole("option", { name: "Spice orders" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(invoices).toHaveFocus();
    fireEvent.keyDown(invoices, { key: "ArrowUp" });
    expect(invoices).toHaveFocus();
  });

  it("jumps to the next option starting with the letters typed", () => {
    folders();
    const invoices = screen.getByRole("option", { name: "Invoices" });
    invoices.focus();
    fireEvent.keyDown(invoices, { key: "s" });
    expect(screen.getByRole("option", { name: "Suppliers" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "s" });
    expect(screen.getByRole("option", { name: "Spice orders" })).toHaveFocus();
  });

  it("picks with a click; a disabled option does nothing", () => {
    const onPick = folders();
    fireEvent.click(screen.getByRole("option", { name: "Inbox" }));
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("option", { name: "Invoices" }));
    expect(onPick).toHaveBeenCalledWith("invoices");
  });

  it("keeps a fixed selection when one is given", () => {
    render(
      <OptionList label="Folder">
        <OptionRow selected>Inbox</OptionRow>
        <OptionRow selected={false}>Archive</OptionRow>
      </OptionList>,
    );
    expect(screen.getByRole("option", { name: "Inbox" })).toHaveAttribute("aria-selected", "true");
    screen.getByRole("option", { name: "Archive" }).focus();
    expect(screen.getByRole("option", { name: "Inbox" })).toHaveAttribute("aria-selected", "true");
  });
});

// jsdom can't match `pointer: coarse`, so this reads the rule from the stylesheet: every option row,
// time-picker rows included, is 44px tall on a touch screen, and no later sized rule undoes it.
describe("option rows on a touch screen", () => {
  it("get a 44px minimum height under a coarse pointer, after and as specific as the sized option rules", () => {
    const css = fs.readFileSync(path.join(__dirname, "..", "styles", "inputs.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const coarse = css.match(/@media \(pointer: coarse\) \{\s*([^{}]+)\{\s*min-height: 44px;\s*\}\s*\}/);
    expect(coarse).not.toBeNull();
    const selectors = coarse![1].split(",").map((s) => s.trim());
    expect(selectors).toEqual(expect.arrayContaining([".xs-option", ".xs-timepicker .xs-option"]));
    const at = css.indexOf(coarse![0]);
    for (const sized of css.matchAll(/([^{}]*\.xs-option[^{}]*)\{[^}]*min-height/g)) {
      if (sized.index! >= at && sized.index! < at + coarse![0].length) continue; // the touch rule itself
      if (sized.index! > at) throw new Error(`sized option rule after the touch rule: ${sized[1].trim()}`);
      for (const sel of sized[1].split(",").map((s) => s.trim())) expect(selectors).toContain(sel);
    }
  });
});
