// SPDX-License-Identifier: AGPL-3.0-only
// Mail shell parts: SidebarNav composed mode (row, twisty, header, button, note, separator) and the rail
// parts (RailItemButton, RailQuota, RailAccount).
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import {
  SidebarNav,
  SidebarNavButton,
  SidebarNavHeader,
  SidebarNavNote,
  SidebarNavNoteButton,
  SidebarNavRow,
  SidebarNavSeparator,
  SidebarNavTwisty,
} from "../sidebar-nav";
import { RailAccount, RailItemButton, RailQuota } from "../rail-parts";

describe("SidebarNav composed mode", () => {
  it("renders children in the named landmark and marks folded / labels", () => {
    const { rerender } = render(
      <SidebarNav label="Folders" folded labels>
        <SidebarNavRow current>
          <SidebarNavButton aria-current="page">Inbox</SidebarNavButton>
        </SidebarNavRow>
      </SidebarNav>,
    );
    const nav = screen.getByRole("navigation", { name: "Folders" });
    expect(nav).toHaveClass("xs-sidenav");
    expect(nav).toHaveAttribute("data-composed", "");
    expect(nav).toHaveAttribute("data-folded", "");
    expect(nav).toHaveAttribute("data-labels", "");
    rerender(
      <SidebarNav label="Folders" labels>
        <span />
      </SidebarNav>,
    );
    // labels mean something only folded
    expect(nav).not.toHaveAttribute("data-labels");
    expect(nav).not.toHaveAttribute("data-folded");
  });

  it("keeps the data-driven mode unchanged without children", () => {
    render(<SidebarNav label="Tags" groups={[{ id: "g", items: [{ id: "a", label: "GST" }] }]} />);
    const nav = screen.getByRole("navigation", { name: "Tags" });
    expect(nav).not.toHaveAttribute("data-composed");
    expect(screen.getByRole("button", { name: "GST" })).toHaveClass("xs-sidenav-item");
  });

  it("draws a row's states as data attributes", () => {
    const { container } = render(<SidebarNavRow current drop="ok" virtual clickable data-testid="r" />);
    const row = container.firstElementChild!;
    expect(row).toHaveClass("xs-sidenav-row");
    for (const a of ["data-current", "data-virtual", "data-clickable"]) expect(row).toHaveAttribute(a, "");
    expect(row).toHaveAttribute("data-drop", "ok");
  });

  it("twisty is a named toggle with aria-expanded", () => {
    const onClick = vi.fn();
    render(<SidebarNavTwisty expanded={false} label="Expand Projects" onClick={onClick} />);
    const b = screen.getByRole("button", { name: "Expand Projects" });
    expect(b).toHaveAttribute("aria-expanded", "false");
    expect(b).toHaveAttribute("type", "button");
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("header folds its section, passes toggle attributes, sub and drop line", () => {
    const onToggle = vi.fn();
    const { container } = render(
      <SidebarNavHeader
        label="Kovalam Spice"
        expanded
        onToggle={onToggle}
        sub
        dropLine="after"
        dragging
        toggleProps={{ "data-testid": "sec" }}
        actions={<button type="button">Add</button>}
      />,
    );
    const toggle = screen.getByTestId("sec");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName("Kovalam Spice");
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
    const row = container.firstElementChild!;
    expect(row).toHaveAttribute("data-sub", "");
    expect(row).toHaveAttribute("data-drop-line", "after");
    expect(row).toHaveAttribute("data-dragging", "");
    // the action is beside the toggle, not inside it
    expect(toggle.contains(screen.getByRole("button", { name: "Add" }))).toBe(false);
  });

  it("note, note button and separator", () => {
    const go = vi.fn();
    const { container } = render(
      <>
        <SidebarNavNote tone="warn" ruled>
          <SidebarNavNoteButton onClick={go}>Auto-reply is on</SidebarNavNoteButton>
        </SidebarNavNote>
        <SidebarNavSeparator data-testid="sep" />
      </>,
    );
    const note = container.querySelector(".xs-sidenav-note")!;
    expect(note).toHaveAttribute("data-tone", "warn");
    expect(note).toHaveAttribute("data-ruled", "");
    fireEvent.click(screen.getByRole("button", { name: "Auto-reply is on" }));
    expect(go).toHaveBeenCalled();
    expect(screen.getByTestId("sep")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByTestId("sep")).toHaveClass("xs-sidenav-sep");
  });
});

describe("rail parts", () => {
  it("RailItemButton is an .xs-app button with aria-current", () => {
    render(<RailItemButton current family="green" aria-label="Kanban">K</RailItemButton>);
    const b = screen.getByRole("button", { name: "Kanban" });
    expect(b).toHaveClass("xs-app");
    expect(b).toHaveAttribute("aria-current", "page");
    expect(b).toHaveAttribute("data-family", "green");
  });

  it("RailQuota names the button, hides the ring and shows the rounded percentage", () => {
    const onClick = vi.fn();
    render(<RailQuota label="Storage" percent={62.4} level="warn" expanded onClick={onClick} />);
    const b = screen.getByRole("button", { name: "Storage" });
    expect(b).toHaveAttribute("aria-expanded", "true");
    expect(b).toHaveTextContent("62%");
    expect(b.querySelector(".xs-progress-ring")).toHaveAttribute("data-tone", "warn");
    expect(screen.queryByRole("progressbar")).toBeNull();
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalled();
  });

  it("RailAccount: current carries a check, add is dashed", () => {
    const { rerender } = render(<RailAccount current aria-label="Anjali">A</RailAccount>);
    const b = screen.getByRole("button", { name: "Anjali" });
    expect(b).toHaveAttribute("aria-current", "true");
    expect(b.querySelector(".xs-rail-acct-check")).not.toBeNull();
    rerender(<RailAccount add aria-label="Add account">+</RailAccount>);
    const add = screen.getByRole("button", { name: "Add account" });
    expect(add).toHaveAttribute("data-add", "");
    expect(add).not.toHaveAttribute("aria-current");
    expect(add.querySelector(".xs-rail-acct-check")).toBeNull();
  });
});
