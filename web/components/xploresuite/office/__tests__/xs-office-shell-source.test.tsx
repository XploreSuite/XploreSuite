// SPDX-License-Identifier: AGPL-3.0-only
// The warm editor started when Files opens is the one the first New uses: the page's editor options do not
// depend on anything that arrives late. The shared bar's source link did (it is set after the page renders),
// so the warm editor (no bar yet) and the document's editor (bar there) differed, and every first New
// replaced the warm editor: a second iframe and a cold engine start at the click.
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useXsOfficeEditorOptions } from '../xs-office-editor';
import { acquireEditor, discardEditor, prewarmEditor, setHostModuleLoaderForTest, type XsOfficeEvent } from '../xs-office-frame-pool';

type ShellWindow = Window & { XploreSuiteShell?: { tokens?: { sourceUrl?: string } } };
const w = window as ShellWindow;
const nav = { connection: { effectiveType: '4g' }, deviceMemory: 8 } as unknown as Navigator;

let attached = 0;
beforeEach(() => {
  attached = 0;
  delete w.XploreSuiteShell;
  setHostModuleLoaderForTest(async () => ({
    attachIframe: async (_iframe: HTMLIFrameElement, init: Record<string, unknown>) => {
      attached += 1;
      // ready at once
      queueMicrotask(() => (init as { onEvent(e: XsOfficeEvent): void }).onEvent({ type: 'ready' }));
      return { load: vi.fn(async () => undefined), setReadOnly: vi.fn(), notify: vi.fn(), snapshot: vi.fn(), destroy: vi.fn(), command: vi.fn(), setName: vi.fn() };
    },
  }));
});
afterEach(() => {
  discardEditor();
  setHostModuleLoaderForTest(null);
  delete w.XploreSuiteShell;
});

describe('the editor options of the page', () => {
  it('are the same before and after the shared bar arrives (no source link in them)', () => {
    const before = renderHook(() => useXsOfficeEditorOptions()).result.current;
    w.XploreSuiteShell = { tokens: { sourceUrl: 'https://src.example/x' } };
    const after = renderHook(() => useXsOfficeEditorOptions()).result.current;
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    expect(after).not.toHaveProperty('sourceUrl');
  });

  it('a cold New uses the warm editor: exactly one editor iframe on the page, even when the bar came in between', async () => {
    const pageOptions = renderHook(() => useXsOfficeEditorOptions()).result.current;
    expect(prewarmEditor(pageOptions, nav)).toBe(true);
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    w.XploreSuiteShell = { tokens: { sourceUrl: 'https://src.example/x' } };
    const editorOptions = renderHook(() => useXsOfficeEditorOptions()).result.current;
    performance.clearMarks('xs-office:frame-replaced');
    const lease = await acquireEditor(editorOptions, { onEvent: () => undefined, host: { saveFile: vi.fn(), saveFileAs: vi.fn(), renameFile: vi.fn(), openUrl: vi.fn() } as never });
    expect(document.querySelectorAll('iframe[data-testid=xs-office-frame]')).toHaveLength(1);
    expect(attached).toBe(1);
    expect(performance.getEntriesByName('xs-office:frame-replaced')).toHaveLength(0);
    lease.release();
  });
});
