// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ListRow } from "../list-row";

describe("ListRow dot={false} (a row that is never unread)", () => {
  it("drops the unread-dot column and marks the row so its parts start at the row inset", () => {
    render(<ListRow onClick={() => {}} dot={false} leading={<span>PM</span>} from="Priya Menon" snippet="priya@kovalamspice.example" />);
    const row = screen.getByRole("button", { name: /Priya Menon/ });
    expect(row).toHaveAttribute("data-no-dot");
    expect(row).toHaveAttribute("data-leading");
    expect(row.querySelector(".xs-row-dot")).toBeNull();
    expect(row.querySelector(".xs-row-lead")).not.toBeNull();
  });

  it("keeps the dot column by default (mail rows)", () => {
    render(<ListRow onClick={() => {}} from="Anil Kumar" subject="GST invoice" />);
    const row = screen.getByRole("button", { name: /Anil Kumar/ });
    expect(row).not.toHaveAttribute("data-no-dot");
    expect(row.querySelector(".xs-row-dot")).not.toBeNull();
  });

  it("does not mark a free-layout row (it has no dot column)", () => {
    render(<ListRow onClick={() => {}} layout="free" dot={false}><span>16:00 Weekly menu planning</span></ListRow>);
    expect(screen.getByRole("button", { name: /Weekly menu/ })).not.toHaveAttribute("data-no-dot");
  });
});
