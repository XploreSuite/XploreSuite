// SPDX-License-Identifier: AGPL-3.0-only
// AppSurface surface="viewer" (the media preview's opaque near-black ground) and the viewer stage's
// data-animate hook (styles/overlays.css), both added for the files previews (F3).
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppSurface } from "../app-surface";

const overlays = readFileSync(path.resolve(__dirname, "../styles/overlays.css"), "utf8");

describe("AppSurface viewer", () => {
  it("marks the pane as the viewer ground", () => {
    render(<AppSurface surface="viewer" role="dialog" aria-label="Preview" />);
    const pane = screen.getByRole("dialog", { name: "Preview" });
    expect(pane).toHaveClass("xs-pane");
    expect(pane).toHaveAttribute("data-surface", "viewer");
  });

  it("is opaque near-black with a light fg, overridable by the brand later", () => {
    const rule = overlays.match(/\.xs-pane\[data-surface="viewer"\]\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    const body = rule![1];
    expect(body).toMatch(/--xs-c-viewer-bg:\s*var\(--xs-brand-viewer-bg,\s*#0e0f14\)/);
    expect(body).toMatch(/--xs-c-viewer-fg:\s*var\(--xs-brand-viewer-fg,\s*#f3f4f7\)/);
    expect(body).toMatch(/background:\s*var\(--xs-c-viewer-bg\)/);
    expect(body).toMatch(/color:\s*var\(--xs-c-viewer-fg\)/);
    // opaque: a plain colour, no alpha or color-mix over the page
    expect(body).not.toMatch(/rgba|\/\s*0?\.\d|color-mix|transparent/);
  });
});

describe("heading level 5", () => {
  it("is a heading at the theme's body size (the viewer bar's file name)", () => {
    const base = readFileSync(path.resolve(__dirname, "../styles/base.css"), "utf8");
    expect(base).toMatch(/\.xs-heading\[data-level="5"\]\s*\{\s*font-size:\s*var\(--xs-fs\);\s*\}/);
  });
});

describe("viewer stage", () => {
  it("eases transform only while data-animate is set, from the motion tokens", () => {
    expect(overlays).toMatch(
      /\.xs-viewer-stage\[data-animate\]\s*\{\s*transition:\s*transform var\(--xs-dur-base\) var\(--xs-ease-standard\);\s*\}/,
    );
    expect(overlays).not.toMatch(/\.xs-viewer-stage\s*\{[^}]*transition/);
  });
});
