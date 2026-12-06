import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The About facts (XsAbout) keep their hierarchy in every theme: the paragraphs at the reading
// size (Text md, the theme's text size), the "Credits" heading semibold at that size, the credit
// lines and the version line smaller (Text xs).

vi.mock("@/components/xploresuite/release-stage-badge", () => ({ ReleaseStageBadge: () => null }));

const { XsAbout } = await import("../xs-about");

beforeEach(() => {
  (window as { XploreSuiteShell?: unknown }).XploreSuiteShell = {
    tokens: {
      name: "XploreSuite",
      sourceUrl: "https://github.com/XploreSuite/XploreSuite",
      credits: [{ name: "Stalwart", role: "mail server", license: "AGPL-3.0-only", url: "https://github.com/stalwartlabs/stalwart" }],
    },
  };
});
afterEach(() => {
  delete (window as { XploreSuiteShell?: unknown }).XploreSuiteShell;
});

describe("XsAbout", () => {
  it("draws its paragraphs at the reading size and the Credits heading semibold at that size", () => {
    render(<XsAbout inDialog />);
    const root = screen.getByTestId("settings-about");
    expect(root).toHaveAttribute("data-size", "md");
    const licence = screen.getByText(/free software under the GNU Affero/).closest(".xs-text")!;
    // inherits the reading size (no smaller size of its own)
    expect(licence.getAttribute("data-size")).toBeNull();
    const heading = screen.getByRole("heading", { name: "Credits" });
    expect(heading).toHaveAttribute("data-size", "md");
    expect(heading).toHaveAttribute("data-weight", "semibold");
  });

  it("keeps the credit lines smaller, with their links as library links", () => {
    render(<XsAbout inDialog />);
    const item = screen.getByRole("listitem");
    expect(item).toHaveAttribute("data-size", "xs");
    expect(screen.getByRole("link", { name: /stalwartlabs\/stalwart/ })).toHaveClass("xs-link");
  });
});
