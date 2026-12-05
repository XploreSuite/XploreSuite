// SPDX-License-Identifier: AGPL-3.0-only
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PickerTrigger } from "../picker-trigger";

describe("PickerTrigger", () => {
  it("without a choice: a dashed chip, no colour of its own", () => {
    const onClick = vi.fn();
    render(<PickerTrigger onClick={onClick}>No label</PickerTrigger>);
    const chip = screen.getByRole("button", { name: "No label" });
    expect(chip).toHaveClass("xs-pick-trigger");
    expect(chip).not.toHaveAttribute("data-swatch");
    expect(chip).not.toHaveAttribute("aria-invalid");
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("with a choice: filled with its colour, given as custom properties", () => {
    render(<PickerTrigger swatch="#d97706" swatchText="#000000">Confidential</PickerTrigger>);
    const chip = screen.getByRole("button", { name: "Confidential" });
    expect(chip).toHaveAttribute("data-swatch", "");
    expect(chip.style.getPropertyValue("--xs-swatch")).toBe("#d97706");
    expect(chip.style.getPropertyValue("--xs-swatch-fg")).toBe("#000000");
    expect(chip.style.backgroundColor).toBe("");
  });

  it("marks a missing required choice as invalid", () => {
    render(<PickerTrigger invalid aria-label="Label: pick one">Pick a label</PickerTrigger>);
    expect(screen.getByRole("button", { name: "Label: pick one" })).toHaveAttribute("aria-invalid", "true");
  });

  // axe color-contrast: the invalid chip pulsed its opacity to .55, which took its red text below 4.5:1.
  it("pulses a missing choice with a ring, never by fading its text", () => {
    const css = fs.readFileSync(path.join(__dirname, "..", "styles", "pickers.css"), "utf8");
    const frames = css.match(/@keyframes xs-pick-pulse\s*\{([\s\S]*?\})\s*\}/);
    expect(frames).not.toBeNull();
    expect(frames![1]).not.toMatch(/opacity|color\s*:|filter/);
    expect(frames![1]).toMatch(/box-shadow/);
    const invalid = css.match(/\.xs-pick-trigger\[aria-invalid="true"\]:not\(\[data-swatch\]\)\s*\{([^}]*)\}/);
    expect(invalid![1]).not.toMatch(/opacity/);
  });
});
