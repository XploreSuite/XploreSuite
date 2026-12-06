// SPDX-License-Identifier: AGPL-3.0-only
import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AvailabilityBlock,
  AvailabilityDot,
  AvailabilityGrid,
  AvailabilityKey,
  AvailabilityRow,
  AvailabilitySlot,
  AvailabilitySlotHandle,
  AvailabilityTick,
} from "../availability";
import { Chip } from "../chip";
import { SwatchDot } from "../swatch-dot";

describe("Availability", () => {
  it("draws an attendee's state as a decorative dot, faint for an optional one", () => {
    const { container } = render(<><AvailabilityDot status="busy" soft /><AvailabilityDot status="free" /></>);
    const [busy, free] = container.querySelectorAll(".xs-avail-dot");
    expect(busy).toHaveAttribute("aria-hidden", "true");
    expect(busy).toHaveAttribute("data-status", "busy");
    expect(busy).toHaveAttribute("data-soft", "");
    expect(free).not.toHaveAttribute("data-soft");
  });

  it("places blocks where the screen says and keeps the screen's data attributes", () => {
    render(<AvailabilityBlock kind="tentative" style={{ insetInlineStart: "25%", width: "10%" }} data-busy="tentative" data-testid="b" />);
    const block = screen.getByTestId("b");
    expect(block).toHaveClass("xs-avail-block");
    expect(block).toHaveAttribute("data-kind", "tentative");
    expect(block).toHaveAttribute("data-busy", "tentative");
    expect(block.style.width).toBe("10%");
  });

  it("marks rows dim, last and head, and hides the hour ticks from screen readers", () => {
    const { container } = render(
      <>
        <AvailabilityRow dim data-testid="dim" />
        <AvailabilityRow last head data-testid="last" />
        <AvailabilityTick data-testid="tick" />
      </>,
    );
    expect(screen.getByTestId("dim")).toHaveAttribute("data-dim", "");
    expect(screen.getByTestId("last")).toHaveAttribute("data-last", "");
    expect(screen.getByTestId("last")).toHaveAttribute("data-head", "");
    expect(container.querySelector(".xs-avail-tick")).toHaveAttribute("aria-hidden", "true");
  });

  it("forwards refs to the grid and the slot, and the slot keeps focus and keys", () => {
    const grid = createRef<HTMLDivElement>();
    const slot = createRef<HTMLDivElement>();
    const onKeyDown = vi.fn();
    render(
      <AvailabilityGrid ref={grid}>
        <AvailabilitySlot ref={slot} tabIndex={0} aria-label="Event, 11:00 to 12:00" onKeyDown={onKeyDown}>
          <AvailabilitySlotHandle data-slot-resize="" />
        </AvailabilitySlot>
      </AvailabilityGrid>,
    );
    expect(grid.current).toHaveClass("xs-avail-grid");
    const el = screen.getByLabelText("Event, 11:00 to 12:00");
    expect(slot.current).toBe(el);
    el.focus();
    expect(el).toHaveFocus();
    fireEvent.keyDown(el, { key: "ArrowRight" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(el.querySelector("[data-slot-resize]")).toHaveAttribute("aria-hidden", "true");
  });

  it("names a legend entry by its text, with the swatch decorative", () => {
    render(<AvailabilityKey kind="unchecked">Not checked</AvailabilityKey>);
    const key = screen.getByText("Not checked");
    const swatch = key.querySelector("[data-swatch]");
    expect(swatch).toHaveAttribute("data-kind", "unchecked");
    expect(swatch).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Chip size sm", () => {
  it("is a compact toggle that still reports aria-pressed", () => {
    const onSelectedChange = vi.fn();
    render(<Chip size="sm" selected={false} onSelectedChange={onSelectedChange}>Optional</Chip>);
    const chip = screen.getByRole("button", { name: "Optional" });
    expect(chip).toHaveAttribute("data-size", "sm");
    expect(chip).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chip);
    expect(onSelectedChange).toHaveBeenCalledWith(true);
  });

  it("leaves the default chip unmarked", () => {
    render(<Chip selected={false}>Busy</Chip>);
    expect(screen.getByRole("button", { name: "Busy" })).not.toHaveAttribute("data-size");
  });
});

describe("SwatchDot shape bar", () => {
  it("draws the colour as a strip, the colour coming in as data", () => {
    const { container } = render(<><SwatchDot shape="bar" color="#1e6f3d" /><SwatchDot color="#1e6f3d" /></>);
    const [bar, dot] = container.querySelectorAll<HTMLElement>(".xs-dot");
    expect(bar).toHaveAttribute("data-shape", "bar");
    expect(bar.style.getPropertyValue("--xs-swatch")).toBe("#1e6f3d");
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(dot).not.toHaveAttribute("data-shape");
  });
});
