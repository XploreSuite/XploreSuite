// SPDX-License-Identifier: AGPL-3.0-only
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
});
