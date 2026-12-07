// SPDX-License-Identifier: AGPL-3.0-only
// A server without the office editor (xs-office-availability.ts): an office file opened (a click, a
// ?edit= link) says so and offers Download instead of starting a frame that cannot load; New says no
// document can be made and makes no file; and Files warms nothing (no editor, no blank documents).
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const office = vi.hoisted(() => ({ available: false }));
const pool = vi.hoisted(() => ({ acquireEditor: vi.fn(), prewarmEditor: vi.fn(() => true) }));
const templates = vi.hoisted(() => ({ prefetchBlankTemplates: vi.fn(), blankTemplate: vi.fn(async () => new ArrayBuffer(300)) }));
const jmap = vi.hoisted(() => ({ createOfficeFile: vi.fn() }));

vi.mock("../xs-office-availability", () => ({ officeAvailable: async () => office.available }));
vi.mock("../xs-office-frame-pool", () => ({
  acquireEditor: pool.acquireEditor,
  prewarmEditor: pool.prewarmEditor,
  blankFromEngine: async () => new ArrayBuffer(300),
  buildEditorOptions: () => ({}),
}));
vi.mock("../xs-office-templates", () => templates);
vi.mock("../xs-office-drafts", () => ({ getDraft: async () => null, putDraft: async () => undefined, deleteDraft: async () => undefined }));
vi.mock("@/components/settings/share-collection-dialog", () => ({ ShareCollectionDialog: () => null }));
vi.mock("../xs-office-jmap", async (importOriginal) => {
  const real = await importOriginal<typeof import("../xs-office-jmap")>();
  const node = { storeId: "n1", name: "Winter menu 2026.docx", size: 48213, blobId: "b1", modified: "2026-12-03T00:00:00Z", parentStoreId: null, rights: null, shared: false };
  return { ...real, createOfficeFile: jmap.createOfficeFile, getOfficeNode: async () => node, getOfficeShareWith: async () => [] };
});

const { XsOfficeEditor, UNAVAILABLE } = await import("../xs-office-editor");
const { XsOfficeHost } = await import("../xs-office-host");
const { useXsOfficeStore } = await import("../xs-office");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useXsOfficeStore.setState({ target: null, creating: false, pending: [] });
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const client = { getCapabilities: () => ({}) } as never;

describe("an office file opened on a server without the editor", () => {
  it("says office editing isn't available and offers Download, with no Try again and no editor frame", async () => {
    office.available = false;
    await act(async () => {
      render(<XsOfficeEditor target={{ mode: "open", storeId: "n1" }} client={client} onBound={() => undefined} onChanged={() => undefined} onClose={() => undefined} />);
    });
    await settle();
    const failed = screen.getByTestId("xs-office-failed");
    expect(failed.getAttribute("data-reason")).toBe("unavailable");
    expect(failed.textContent).toContain(UNAVAILABLE);
    expect(failed.textContent).toContain("Download Winter menu 2026.docx");
    expect(within(failed).getByRole("button", { name: /Download/ })).toBeTruthy();
    expect(screen.queryByTestId("xs-office-try-again")).toBeNull();
    expect(pool.acquireEditor).not.toHaveBeenCalled();
  });

  it("New makes no file and says why", async () => {
    office.available = false;
    useXsOfficeStore.setState({ creating: true });
    await act(async () => {
      render(
        <XsOfficeEditor
          target={{ mode: "new", ext: "docx", name: "Untitled document.docx", parentStoreId: null, requestId: "r1" }}
          client={client} onBound={() => undefined} onChanged={() => undefined} onClose={() => undefined}
        />,
      );
    });
    await settle();
    expect(screen.getByTestId("xs-office-failed").getAttribute("data-reason")).toBe("unavailable");
    expect(jmap.createOfficeFile).not.toHaveBeenCalled();
    expect(useXsOfficeStore.getState().pending).toEqual([]);
    expect(useXsOfficeStore.getState().creating).toBe(false);
    expect(pool.acquireEditor).not.toHaveBeenCalled();
  });
});

describe("Files warming the editor", () => {
  const intent = async () => {
    const row = document.createElement("div");
    row.setAttribute("data-resource", "Winter menu 2026.docx");
    row.tabIndex = 0;
    document.body.appendChild(row);
    await act(async () => { row.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
    await settle();
    row.remove();
  };

  it("warms nothing on a server without the editor", async () => {
    office.available = false;
    render(<XsOfficeHost client={client} onChanged={() => undefined} />);
    await intent();
    expect(pool.prewarmEditor).not.toHaveBeenCalled();
    expect(templates.prefetchBlankTemplates).not.toHaveBeenCalled();
  });

  it("warms the editor and fetches the blank documents where it is", async () => {
    office.available = true;
    render(<XsOfficeHost client={client} onChanged={() => undefined} />);
    await intent();
    expect(pool.prewarmEditor).toHaveBeenCalledTimes(1);
    expect(templates.prefetchBlankTemplates).toHaveBeenCalledTimes(1);
  });
});
