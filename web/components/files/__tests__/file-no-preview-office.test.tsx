// SPDX-License-Identifier: AGPL-3.0-only
// An office document on a server without the office editor opens in the no-preview pane, which says
// office editing isn't available (instead of "no preview") and keeps Download.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileNoPreview } from "../file-no-preview";
import type { FileResource } from "@/stores/file-store";

vi.mock("@/lib/debug", () => ({ debug: { log: () => {}, warn: () => {}, error: () => {} } }));
vi.mock("@/lib/standalone-display", () => ({ canOpenUrlInNewWindow: () => false }));

const doc = {
  id: "fn-winter", name: "Winter menu 2026.docx", serverName: "Winter menu 2026.docx", isDirectory: false,
  contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  contentLength: 48213, lastModified: "2026-12-03T00:00:00Z", blobId: "b-w", parentId: null,
} as FileResource;

afterEach(() => cleanup());

describe("an office document without the office editor", () => {
  it("says office editing isn't available, with Download", () => {
    render(<FileNoPreview resource={doc} onClose={vi.fn()} onDownload={vi.fn()} officeUnavailable />);
    expect(screen.getByTestId("file-office-unavailable").textContent).toBe("office_unavailable");
    expect(screen.queryByText("no_preview")).toBeNull();
    expect(screen.getAllByRole("button", { name: /download/ })).toHaveLength(1);
  });

  it("any other file keeps the plain no-preview line", () => {
    render(<FileNoPreview resource={doc} onClose={vi.fn()} onDownload={vi.fn()} />);
    expect(screen.getByText("no_preview")).toBeTruthy();
    expect(screen.queryByTestId("file-office-unavailable")).toBeNull();
  });
});
