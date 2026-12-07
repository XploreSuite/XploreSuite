// SPDX-License-Identifier: AGPL-3.0-only
// The header turns ready in the same moment the new document is shown (with the focus in it): a
// document that already takes keys never shows "not ready" controls while React waits for the thread.
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const lease = vi.hoisted(() => ({
  iframe: null as unknown as HTMLIFrameElement,
  active: true,
  capabilities: { command: true },
  handle: { load: async () => undefined, setReadOnly: () => undefined, notify: () => undefined, command: () => undefined, setName: () => undefined },
  show: (_slot: HTMLElement) => undefined,
  focus: () => undefined,
  hide: () => undefined,
  release: () => undefined,
}));

vi.mock('../xs-office-frame-pool', () => ({
  acquireEditor: async () => lease,
  blankFromEngine: async () => new ArrayBuffer(300),
  buildEditorOptions: () => ({}),
}));
vi.mock('../xs-office-templates', () => ({ blankTemplate: async () => new ArrayBuffer(300) }));
vi.mock('../xs-office-availability', () => ({ officeAvailable: async () => true }));
vi.mock('../xs-office-drafts', () => ({ getDraft: async () => null, putDraft: async () => undefined, deleteDraft: async () => undefined }));
vi.mock('@/components/settings/share-collection-dialog', () => ({ ShareCollectionDialog: () => null }));
vi.mock('../xs-office-jmap', async (importOriginal) => {
  const real = await importOriginal<typeof import('../xs-office-jmap')>();
  const node = { storeId: 'n1', name: 'Untitled document.docx', size: 300, blobId: 'b1', modified: '2026-12-05T00:00:00Z', parentStoreId: null, rights: null, shared: false };
  return {
    ...real,
    createOfficeFile: async () => node,
    getOfficeNode: async () => node,
    getOfficeShareWith: async () => [],
  };
});

const { XsOfficeEditor } = await import('../xs-office-editor');

afterEach(() => vi.restoreAllMocks());

describe('a new document', () => {
  it("shows the header ready in the same moment it is shown and focused, not after React's next turn", async () => {
    const phaseAt: Record<string, string | null> = {};
    const phase = () => document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-phase') ?? null;
    const realMark = performance.mark.bind(performance);
    vi.spyOn(performance, 'mark').mockImplementation(((name: string, opts?: PerformanceMarkOptions) => {
      if (name === 'xs-office:loaded') phaseAt.loaded = phase();
      return realMark(name, opts);
    }) as typeof performance.mark);
    vi.spyOn(lease, 'focus').mockImplementation(() => { phaseAt.focus = phase(); });
    await act(async () => {
      render(
        <XsOfficeEditor
          target={{ mode: 'new', ext: 'docx', name: 'Untitled document.docx', parentStoreId: null, requestId: 'r1' }}
          client={{} as never}
          onBound={() => undefined}
          onChanged={() => undefined}
          onClose={() => undefined}
        />,
      );
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(phaseAt).toEqual({ loaded: 'ready', focus: 'ready' });
  });
});
