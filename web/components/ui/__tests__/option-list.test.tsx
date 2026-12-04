// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { OptionGroupLabel, OptionList, OptionRow, OptionSeparator } from "../option-list";

function folders(onPick = vi.fn()) {
  render(
    <OptionList label="Move to">
      <OptionGroupLabel>Recent</OptionGroupLabel>
      <OptionRow disabled onClick={() => onPick("inbox")}>Inbox</OptionRow>
      <OptionRow onClick={() => onPick("invoices")}>Invoices</OptionRow>
      <OptionSeparator />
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
    expect(screen.getByRole("separator")).toHaveClass("xs-listbox-sep");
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
