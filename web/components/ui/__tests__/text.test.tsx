// SPDX-License-Identifier: AGPL-3.0-only
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { Text } from "../text";

describe("Text", () => {
  it("renders a span with the xs-text role and no look attributes by default", () => {
    render(<Text>Kovalam Spice</Text>);
    const el = screen.getByText("Kovalam Spice");
    expect(el.tagName).toBe("SPAN");
    expect(el).toHaveClass("xs-text");
    expect(el).not.toHaveAttribute("data-size");
    expect(el).not.toHaveAttribute("data-tone");
  });

  it("carries size, tone, weight, numeric and truncate as data attributes", () => {
    render(<Text size="xs" tone="muted" weight="semibold" numeric truncate>10:42</Text>);
    const el = screen.getByText("10:42");
    expect(el).toHaveAttribute("data-size", "xs");
    expect(el).toHaveAttribute("data-tone", "muted");
    expect(el).toHaveAttribute("data-weight", "semibold");
    expect(el).toHaveAttribute("data-numeric", "");
    expect(el).toHaveAttribute("data-truncate", "");
  });

  it("inherit tone leaves the colour alone", () => {
    render(<Text tone="inherit">Inbox</Text>);
    expect(screen.getByText("Inbox")).not.toHaveAttribute("data-tone");
  });

  it("renders the element asked for, keeps other props and forwards the ref", () => {
    const ref = createRef<HTMLElement>();
    render(<Text as="p" ref={ref} id="t1" dir="auto" className="mt-1">GST invoice</Text>);
    const el = screen.getByText("GST invoice");
    expect(el.tagName).toBe("P");
    expect(el).toHaveAttribute("id", "t1");
    expect(el).toHaveAttribute("dir", "auto");
    expect(el).toHaveClass("xs-text", "mt-1");
    expect(ref.current).toBe(el);
  });

  // axe color-contrast: the subtle tone drew text in the control-border colour (about 3.5:1).
  it("draws every text tone in a colour that reads on the surface (4.5:1) in every theme", () => {
    const styles = path.join(__dirname, "..", "styles");
    const base = fs.readFileSync(path.join(styles, "base.css"), "utf8");
    const toneVar = (tone: string) => base.match(new RegExp(`\\.xs-text\\[data-tone="${tone}"\\]\\s*\\{\\s*color:\\s*var\\((--xs-c-[a-z-]+)\\)`))?.[1];
    expect(toneVar("subtle")).toBe("--xs-c-muted");
    const tokens = fs.readFileSync(path.join(styles, "tokens.generated.css"), "utf8");
    const lum = (hex: string) => {
      const n = hex.replace("#", "");
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    let themes = 0;
    for (const block of tokens.split("}")) {
      const surface = block.match(/--xs-c-surface:\s*(#[0-9a-fA-F]{6})/)?.[1];
      const muted = block.match(/--xs-c-muted:\s*(#[0-9a-fA-F]{6})/)?.[1];
      if (!surface || !muted) continue;
      themes++;
      expect(ratio(muted, surface), `muted ${muted} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(themes).toBeGreaterThan(1);
  });
});
