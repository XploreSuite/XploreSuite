// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ListRow, ListRows } from "../list-row";

describe("ListRow layout=free rowRole=row (the message list's row)", () => {
  it("renders a grid row with the caller's parts and ARIA, no option/button semantics of its own", () => {
    render(
      <div role="treegrid" aria-label="Messages">
        <ListRow layout="free" rowRole="row" aria-label="Anil Kumar, GST invoice" aria-selected aria-current="true" tabIndex={-1}>
          <div role="gridcell"><span className="xs-row-from">Anil Kumar</span></div>
        </ListRow>
      </div>,
    );
    const row = screen.getByRole("row", { name: "Anil Kumar, GST invoice" });
    expect(row.tagName).toBe("DIV");
    expect(row).toHaveClass("xs-row");
    expect(row).toHaveAttribute("data-layout", "free");
    expect(row).toHaveAttribute("aria-selected", "true");
    expect(row).toHaveAttribute("aria-current", "true");
    expect(row).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("gridcell")).toHaveTextContent("Anil Kumar");
    expect(row.querySelector(".xs-row-dot")).toBeNull();
  });

  it("states unread, checked, pressed, dragging and read fill as data attributes", () => {
    const { rerender } = render(<ListRow layout="free" rowRole="row" aria-label="r">x</ListRow>);
    const row = screen.getByRole("row");
    for (const a of ["data-unread", "data-checked", "data-pressed", "data-dragging", "data-read-fill"]) expect(row).not.toHaveAttribute(a);
    rerender(<ListRow layout="free" rowRole="row" aria-label="r" unread checked pressed dragging readFill>x</ListRow>);
    for (const a of ["data-unread", "data-checked", "data-pressed", "data-dragging", "data-read-fill"]) expect(row).toHaveAttribute(a, "");
  });

  it("lets the caller state read in data (data-unread=\"false\") and keeps its handlers", () => {
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    render(<ListRow layout="free" rowRole="row" aria-label="r" data-unread="false" onClick={onClick} onKeyDown={onKeyDown}>x</ListRow>);
    const row = screen.getByRole("row");
    expect(row).toHaveAttribute("data-unread", "false");
    fireEvent.click(row);
    fireEvent.keyDown(row, { key: " " });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });

  it("forwards the ref to the row element", () => {
    const ref = React.createRef<HTMLElement>();
    render(<ListRow ref={ref} layout="free" rowRole="row" aria-label="r">x</ListRow>);
    expect(ref.current).toBe(screen.getByRole("row"));
  });

  it("free layout in a listbox stays an option and draws the caller's children instead of the three lines", () => {
    render(
      <ListRows mode="listbox" label="Files">
        <ListRow layout="free" selected aria-label="Quote.pdf"><span>Quote.pdf, 84 KB</span></ListRow>
      </ListRows>,
    );
    const opt = screen.getByRole("option", { name: "Quote.pdf" });
    expect(opt).toHaveAttribute("aria-selected", "true");
    expect(opt).toHaveTextContent("Quote.pdf, 84 KB");
    expect(opt.querySelector(".xs-row-from")).toBeNull();
  });

  it("the default row is unchanged: from, subject, snippet and the unread name", () => {
    render(
      <ListRows label="Messages">
        <ListRow from="Priya Menon" subject="Team lunch" snippet="Friday at 1:00" time="Mon" unread />
      </ListRows>,
    );
    const btn = screen.getByRole("button");
    expect(btn).not.toHaveAttribute("data-layout");
    expect(btn).toHaveTextContent("Priya Menon (unread)");
    expect(btn.querySelector(".xs-row-subj")).toHaveTextContent("Team lunch");
  });
});
