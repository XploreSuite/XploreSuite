// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SketchBar, SketchDot, SketchFrame, SketchIcon, SketchPanel, SketchRow, SketchSample } from "../sketch";

const css = readFileSync(path.resolve(__dirname, "../styles/sketch.css"), "utf8");

describe("Sketch parts", () => {
  it("draw with library classes and data attributes, sizes in px", () => {
    const { container } = render(
      <span aria-hidden="true">
        <SketchFrame>
          <SketchRow focus="thick" selected><SketchDot size={10} tone="accent" /><SketchBar width={40} tone="strong" thick grow /></SketchRow>
          <SketchPanel edge="end" raised />
          <SketchSample kind="dyslexia">Abc</SketchSample>
          <SketchIcon size={14} tone="accent" filled><svg /></SketchIcon>
        </SketchFrame>
      </span>,
    );
    const frame = container.querySelector(".xs-sketch")!;
    expect(frame).toHaveAttribute("data-slot", "sketch");
    const row = frame.querySelector(".xs-sketch-row")!;
    expect(row).toHaveAttribute("data-focus", "thick");
    expect(row).toHaveAttribute("data-sel", "");
    const dot = frame.querySelector<HTMLElement>(".xs-sketch-dot")!;
    expect(dot).toHaveAttribute("data-tone", "accent");
    expect(dot.style.width).toBe("10px");
    const bar = frame.querySelector<HTMLElement>(".xs-sketch-bar")!;
    expect(bar).toHaveAttribute("data-tone", "strong");
    expect(bar).toHaveAttribute("data-thick", "");
    expect(bar).toHaveAttribute("data-grow", "");
    expect(bar.style.width).toBe("40px");
    expect(frame.querySelector(".xs-sketch-panel")).toHaveAttribute("data-edge", "end");
    expect(frame.querySelector(".xs-sketch-sample")).toHaveAttribute("data-kind", "dyslexia");
    const ic = frame.querySelector<HTMLElement>(".xs-sketch-ic")!;
    expect(ic).toHaveAttribute("data-fill", "");
    expect(ic.style.height).toBe("14px");
  });

  it("leaves defaults unmarked (soft bar, soft dot, muted icon)", () => {
    const { container } = render(<SketchFrame><SketchBar width="60%" /><SketchDot /><SketchIcon size={12}><svg /></SketchIcon></SketchFrame>);
    expect(container.querySelector(".xs-sketch-bar")).not.toHaveAttribute("data-tone");
    expect(container.querySelector(".xs-sketch-dot")).not.toHaveAttribute("data-tone");
    expect(container.querySelector(".xs-sketch-ic")).not.toHaveAttribute("data-tone");
  });

  it("styles: theme colours, the theme focus outline, the dyslexia preset's font", () => {
    expect(css).toMatch(/\.xs-sketch-row\[data-focus="thick"\]\s*\{\s*outline:\s*2\.5px solid var\(--xs-c-focus\)/);
    expect(css).toMatch(/\.xs-sketch-row\[data-focus="inset"\]\s*\{\s*outline:\s*2px solid var\(--xs-c-focus\);\s*outline-offset:\s*-2px/);
    expect(css).toMatch(/\.xs-sketch-sample\[data-kind="dyslexia"\][^}]*"Atkinson Hyperlegible Next"/);
    // exactly the dyslexia preset's letter spacing (letterSpacing "wide" = .05em in app/accessibility.css)
    expect(css).toMatch(/\.xs-sketch-sample\[data-kind="dyslexia"\]\s*\{[^}]*letter-spacing:\s*\.05em;/);
    const a11y = readFileSync(path.resolve(__dirname, "../../../app/accessibility.css"), "utf8");
    expect(a11y).toMatch(/\[data-letter-spacing="wide"\]\s*\{\s*--a11y-letter-spacing:\s*0\.05em;/);
    const xs = readFileSync(path.resolve(__dirname, "../styles/xs-ui.css"), "utf8");
    expect(xs).toMatch(/@import "\.\/sketch\.css";/);
  });
});
