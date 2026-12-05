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

describe("RailQuota's name (WCAG 2.5.3 label in name)", () => {
  it.each([
    ["Storage", 38, "ok"],
    ["Storage nearly full", 86.2, "warn"],
    ["Storage full", 100, "bad"],
  ] as const)("%s: the name holds the percentage shown, after the label", (label, percent, level) => {
    render(<RailQuota label={label} percent={percent} level={level} />);
    const shown = `${Math.round(percent)}%`;
    const b = screen.getByRole("button", { name: `${label} ${shown}` });
    // Everything the button shows (the percentage) is in its name.
    expect(b.textContent?.trim()).toBe(shown);
    expect(b.getAttribute("aria-label")).toContain(b.textContent!.trim());
  });
});

describe("RailAccount's name and look (WCAG 2.5.3, 1.4.3)", () => {
  it("names the button by the account and the initials it shows", () => {
    render(<RailAccount name="Accounts desk" initials="AD"><span>AD</span></RailAccount>);
    const b = screen.getByRole("button", { name: "Accounts desk, AD" });
    // The visible initials are a word of the name, outside brackets (label-in-name checks drop those).
    expect(b.getAttribute("aria-label")!.replace(/\([^)]*\)/g, "").split(/[\s,]+/)).toContain(b.textContent!.trim());
  });

  it("is named by the account alone when no initials show (a photo)", () => {
    render(<RailAccount name="Anjali Nair"><img alt="" src="data:," /></RailAccount>);
    expect(screen.getByRole("button", { name: "Anjali Nair" })).toBeInTheDocument();
  });

  it("does not dim the other accounts (their initials keep 4.5:1)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(process.cwd(), "components/ui/styles/mail-shell.css"), "utf8");
    const rules = css.match(/\.xs-rail-acct[^{]*\{[^}]*\}/g) ?? [];
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) expect(rule, rule).not.toMatch(/opacity:\s*\.?\d/);
  });
});

describe("phone tab bar contrast (WCAG 1.4.3)", () => {
  it("draws the open tab in a token that reads at 4.5:1 on the bar's surface in all 10 theme and mode pairs", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(process.cwd(), "components/ui/styles/mail-shell.css"), "utf8");
    const rule = css.match(/\.xs-rail\[data-orientation="horizontal"\]\[data-tabbar\] \.xs-app\[aria-current\] \{([^}]*)\}/);
    const token = rule?.[1].match(/(?:^|;|\s)color:\s*var\((--xs-c-[a-z-]+)\)/)?.[1];
    expect(token).toBe("--xs-c-link");
    const bar = css.match(/\.xs-rail\[data-orientation="horizontal"\]\[data-tabbar\] \{([^}]*)\}/)?.[1] ?? "";
    expect(bar).toMatch(/background:\s*var\(--xs-c-surface\)/);

    const tokens = readFileSync(join(process.cwd(), "components/ui/styles/tokens.generated.css"), "utf8");
    const lum = (hex: string) => {
      const h = hex.replace("#", "");
      const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const pairs: string[] = [];
    for (const [, sel, body] of tokens.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const fg = body.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{3,6});`))?.[1];
      const bg = body.match(/--xs-c-surface:\s*(#[0-9a-fA-F]{3,6});/)?.[1];
      if (!fg || !bg) continue;
      pairs.push(sel.trim());
      expect(ratio(fg, bg), `${sel.trim()}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(pairs.length).toBe(10);
  });
});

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
    const b = screen.getByRole("button", { name: "Storage 62%" });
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
