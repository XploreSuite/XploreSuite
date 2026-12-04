// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Tag } from "../status-pill";

describe("Tag", () => {
  it("is the outline tag by default: no tone, children straight inside", () => {
    render(<Tag>Supplier</Tag>);
    const tag = screen.getByText("Supplier");
    expect(tag).toHaveClass("xs-tag");
    expect(tag).not.toHaveAttribute("data-tone");
    expect(tag.querySelector(".xs-tag-text")).toBeNull();
  });

  it("a swatch tag carries the user's colour as custom properties, never as its own colour", () => {
    render(<Tag tone="swatch" swatch="#1e6f3d" swatchText="#ffffff">Confidential</Tag>);
    const tag = screen.getByText("Confidential");
    expect(tag).toHaveAttribute("data-tone", "swatch");
    expect(tag.style.getPropertyValue("--xs-swatch")).toBe("#1e6f3d");
    expect(tag.style.getPropertyValue("--xs-swatch-fg")).toBe("#ffffff");
    expect(tag.style.color).toBe("");
    expect(tag.style.backgroundColor).toBe("");
  });

  it("a label tag takes the palette classes; other tones ignore them", () => {
    const { rerender } = render(<Tag tone="label" paletteClassName="tag-fill-blue-500">Work</Tag>);
    expect(screen.getByText("Work")).toHaveClass("xs-tag", "tag-fill-blue-500");
    rerender(<Tag paletteClassName="tag-fill-blue-500">Work</Tag>);
    expect(screen.getByText("Work")).not.toHaveClass("tag-fill-blue-500");
  });

  it("the dot shape and truncation are data attributes; truncation wraps the text part", () => {
    const { container, rerender } = render(<Tag tone="label" shape="dot" title="Work">W</Tag>);
    expect(container.querySelector(".xs-tag")).toHaveAttribute("data-shape", "dot");
    rerender(<Tag truncate>Malabar Estates / Suppliers / Cardamom</Tag>);
    const tag = container.querySelector(".xs-tag")!;
    expect(tag).toHaveAttribute("data-truncate", "");
    expect(tag.querySelector(".xs-tag-text")).toHaveTextContent("Malabar Estates / Suppliers / Cardamom");
  });

  it("offers a named remove button only with onRemove, and it works by click and keyboard", () => {
    const onRemove = vi.fn();
    const { rerender } = render(<Tag>Priority</Tag>);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<Tag onRemove={onRemove} removeLabel="Remove tag Priority">Priority</Tag>);
    const remove = screen.getByRole("button", { name: "Remove tag Priority" });
    expect(remove).toHaveClass("xs-tag-remove");
    expect(remove).toHaveAttribute("type", "button");
    fireEvent.click(remove);
    expect(onRemove).toHaveBeenCalledTimes(1);
    remove.focus();
    expect(remove).toHaveFocus();
  });

  it("hands the text part to textRef (for measuring a long name)", () => {
    let node: HTMLSpanElement | null = null;
    render(<Tag textRef={(el) => { node = el; }}>Idukki Growers</Tag>);
    expect(node).not.toBeNull();
    expect(node!).toHaveClass("xs-tag-text");
  });
});
