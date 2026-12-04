// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PickerRow, PickerStaticRow } from "../picker-row";

describe("PickerRow", () => {
  it("is a menu row named by its label, with a hint and a chevron", () => {
    const onClick = vi.fn();
    render(<PickerRow hint="Already in the rule" chevron onClick={onClick}>Move from Kovalam Spice</PickerRow>);
    const row = screen.getByRole("menuitem", { name: /Move from Kovalam Spice/ });
    expect(row).toHaveClass("xs-menu-item", "xs-pick-row");
    expect(row.querySelector("[data-menu-label]")).toHaveTextContent("Move from Kovalam Spice");
    expect(row.querySelector(".xs-menu-hint")).toHaveTextContent("Already in the rule");
    expect(row.querySelector(".xs-menu-chev")).not.toBeNull();
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("toggles as a menuitemcheckbox with a tick or a dash for some", () => {
    render(
      <>
        <PickerRow role="menuitemcheckbox" aria-checked mark="check">Invoices</PickerRow>
        <PickerRow role="menuitemcheckbox" aria-checked="mixed" mark="mixed">Suppliers</PickerRow>
      </>,
    );
    const on = screen.getByRole("menuitemcheckbox", { name: "Invoices" });
    expect(on).toHaveAttribute("aria-checked", "true");
    expect(on.querySelector('.xs-pick-mark[data-kind="check"]')).not.toBeNull();
    const some = screen.getByRole("menuitemcheckbox", { name: "Suppliers" });
    expect(some).toHaveAttribute("aria-checked", "mixed");
    expect(some.querySelector('.xs-pick-mark[data-kind="mixed"]')).not.toBeNull();
  });

  it("is a danger row only while it can be used; disabled does nothing", () => {
    const onClick = vi.fn();
    const { rerender } = render(<PickerRow danger onClick={onClick}>Block sender</PickerRow>);
    expect(screen.getByRole("menuitem")).toHaveAttribute("data-variant", "danger");
    rerender(<PickerRow danger disabled onClick={onClick}>Block sender</PickerRow>);
    const row = screen.getByRole("menuitem");
    expect(row).not.toHaveAttribute("data-variant");
    expect(row).toBeDisabled();
    fireEvent.click(row);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("indents by depth and takes the touch size", () => {
    render(<PickerRow size="touch" depth={2}>Invoices 2026</PickerRow>);
    const row = screen.getByRole("menuitem");
    expect(row).toHaveAttribute("data-size", "touch");
    expect(row).toHaveAttribute("data-depth", "");
    expect(row.style.getPropertyValue("--xs-depth")).toBe("2");
  });

  it("a static row is not a choice", () => {
    render(<PickerStaticRow depth={1}>Projects</PickerStaticRow>);
    expect(screen.queryByRole("menuitem")).toBeNull();
    expect(screen.getByText("Projects").closest(".xs-pick-static")).not.toBeNull();
  });
});
