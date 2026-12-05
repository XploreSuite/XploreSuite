import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const here = vi.hoisted(() => ({ cross: null as string | null }));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("@/i18n/navigation", () => ({
  Link: React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>(function L(p, ref) {
    return <a ref={ref} data-router="" {...p} />;
  }),
}));
vi.mock("@/lib/xploresuite/suite-href", () => ({ crossMountHrefHere: () => here.cross }));

import { SuiteLink } from "../suite-link";

describe("SuiteLink", () => {
  it("is the app's router link under the home mount", () => {
    here.cross = null;
    render(<SuiteLink href="/settings">Settings</SuiteLink>);
    const a = screen.getByRole("link", { name: "Settings" });
    expect(a.hasAttribute("data-router")).toBe(true);
    expect(a.getAttribute("href")).toBe("/settings");
  });

  it("is a plain full-load anchor into the home mount under a section mount", () => {
    here.cross = "/webmail/en/settings";
    render(<SuiteLink href="/settings" className="x">Settings</SuiteLink>);
    const a = screen.getByRole("link", { name: "Settings" });
    expect(a.hasAttribute("data-router")).toBe(false);
    expect(a.getAttribute("href")).toBe("/webmail/en/settings");
    expect(a.className).toBe("x");
  });
});
