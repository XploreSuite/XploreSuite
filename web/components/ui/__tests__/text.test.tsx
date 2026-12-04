// SPDX-License-Identifier: AGPL-3.0-only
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
});
