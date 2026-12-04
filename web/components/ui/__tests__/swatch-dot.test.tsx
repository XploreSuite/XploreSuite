// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SwatchDot } from "../swatch-dot";

describe("SwatchDot", () => {
  it("carries a colour value as --xs-swatch, never as its own background", () => {
    const { container } = render(<SwatchDot color="#d97706" />);
    const dot = container.firstElementChild as HTMLElement;
    expect(dot).toHaveClass("xs-dot");
    expect(dot).toHaveAttribute("aria-hidden", "true");
    expect(dot.style.getPropertyValue("--xs-swatch")).toBe("#d97706");
    expect(dot.style.background).toBe("");
    expect(dot).not.toHaveAttribute("data-palette");
  });

  it("steps back to the user's tag palette class", () => {
    const { container } = render(<SwatchDot paletteClassName="bg-red-500" size="lg" />);
    const dot = container.firstElementChild as HTMLElement;
    expect(dot).toHaveClass("xs-dot", "bg-red-500");
    expect(dot).toHaveAttribute("data-palette", "");
    expect(dot).toHaveAttribute("data-size", "lg");
    expect(dot.style.getPropertyValue("--xs-swatch")).toBe("");
  });

  it("draws an empty ring for no colour, ignoring a palette class", () => {
    const { container } = render(<SwatchDot empty paletteClassName="bg-red-500" />);
    const dot = container.firstElementChild as HTMLElement;
    expect(dot).toHaveAttribute("data-empty", "");
    expect(dot).not.toHaveClass("bg-red-500");
  });
});
