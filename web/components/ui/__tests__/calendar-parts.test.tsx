// SPDX-License-Identifier: AGPL-3.0-only
// The library additions the calendar sidebar and pop-up use: CalendarDayButton's "marked" day,
// CheckMark (a checkbox's look for a row that is itself the checkbox) and PopoverPanel's fill mode.
import type * as React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarDayButton } from "../calendar";
import { CheckMark } from "../checkbox";
import { PopoverPanel } from "../popover";

type DayProps = React.ComponentProps<typeof CalendarDayButton>;
const day = { isoDate: "2026-12-06" } as unknown as DayProps["day"];

describe("CalendarDayButton marked", () => {
  it("marks a day with something on it", () => {
    render(<CalendarDayButton day={day} modifiers={{ marked: true }}>6</CalendarDayButton>);
    expect(screen.getByRole("button", { name: "6" })).toHaveAttribute("data-marked");
  });

  it("leaves an ordinary day unmarked", () => {
    render(<CalendarDayButton day={day} modifiers={{}}>6</CalendarDayButton>);
    expect(screen.getByRole("button", { name: "6" })).not.toHaveAttribute("data-marked");
  });
});

describe("CheckMark", () => {
  it("is the checkbox look, decorative, in the checked state", () => {
    const { container } = render(<CheckMark checked />);
    const mark = container.firstElementChild as HTMLElement;
    expect(mark).toHaveClass("xs-checkbox");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-state", "checked");
    expect(mark).not.toHaveAttribute("role");
  });

  it("takes the user's colour as --xs-swatch and the tick colour as --xs-swatch-on", () => {
    const { container } = render(<CheckMark checked swatch="#0b8043" swatchOn="#ffffff" />);
    const mark = container.firstElementChild as HTMLElement;
    expect(mark).toHaveAttribute("data-swatch");
    expect(mark.style.getPropertyValue("--xs-swatch")).toBe("#0b8043");
    expect(mark.style.getPropertyValue("--xs-swatch-on")).toBe("#ffffff");
    expect(mark.style.getPropertyValue("--xs-c-on")).toBe("");
  });

  it("without a swatch is the plain unchecked box", () => {
    const { container } = render(<CheckMark checked={false} />);
    const mark = container.firstElementChild as HTMLElement;
    expect(mark).toHaveAttribute("data-state", "unchecked");
    expect(mark).not.toHaveAttribute("data-swatch");
  });
});

describe("PopoverPanel fill", () => {
  it("marks a window-filling popover so it drops the card radius, border and shadow", () => {
    render(<PopoverPanel aria-label="Event" fill />);
    expect(screen.getByRole("dialog", { name: "Event" })).toHaveAttribute("data-fill");
  });

  it("is a card by default", () => {
    render(<PopoverPanel aria-label="Event" />);
    expect(screen.getByRole("dialog", { name: "Event" })).not.toHaveAttribute("data-fill");
  });
});
