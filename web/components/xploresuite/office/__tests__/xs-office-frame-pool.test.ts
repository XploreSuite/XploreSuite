// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acquireEditor, buildEditorOptions, canPrewarm, discardEditor, editorFrameState, prewarmEditor, setHostModuleLoaderForTest,
  type EditorCallbacks, type XsOfficeEvent, type XsOfficeHandle,
} from '../xs-office-frame-pool';
import { XS_OFFICE_HEADER_H } from '../xs-office';

interface Attached {
  iframe: HTMLIFrameElement;
  init: { onEvent(e: XsOfficeEvent): void; host: Record<string, (req: unknown) => Promise<unknown>>; options: Record<string, unknown> };
  handle: XsOfficeHandle & { load: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn>; command: ReturnType<typeof vi.fn> };
}

let attached: Attached[] = [];
const options = buildEditorOptions({ userName: 'Anita', downloadsOff: false });

function callbacks(): EditorCallbacks & { events: XsOfficeEvent[] } {
  const events: XsOfficeEvent[] = [];
  return {
    events,
    onEvent: (e) => events.push(e),
    host: {
      saveFile: vi.fn(async () => ({ ok: true as const, version: 'v2' })),
      saveFileAs: vi.fn(async () => ({ ok: false as const, reason: 'other' as const })),
      renameFile: vi.fn(async () => ({ ok: true as const, name: 'n', version: 'v' })),
      openUrl: vi.fn(async () => ({ ok: true as const })),
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
let seen = 0;
/** The next editor that attaches, told it is ready. */
async function started(): Promise<Attached> {
  for (let i = 0; i < 50 && attached.length <= seen; i++) await flush();
  seen = attached.length;
  const a = attached[attached.length - 1];
  a.init.onEvent({ type: 'ready' });
  return a;
}

beforeEach(() => {
  attached = [];
  seen = 0;
  setHostModuleLoaderForTest(async () => ({
    attachIframe: async (iframe: HTMLIFrameElement, init: Record<string, unknown>) => {
      const handle = {
        load: vi.fn(async () => undefined),
        setReadOnly: vi.fn(),
        notify: vi.fn(),
        snapshot: vi.fn(async () => ({ name: 'x', bytes: new ArrayBuffer(1) })),
        destroy: vi.fn(),
        command: vi.fn(),
        setName: vi.fn(),
      };
      attached.push({ iframe, init: init as unknown as Attached['init'], handle });
      return handle;
    },
  }));
});
afterEach(() => setHostModuleLoaderForTest(null));

describe('the warm editor', () => {
  it('starts one iframe, outside React, hidden until shown; the editor gets titleRow:false and no download button', async () => {
    const p = acquireEditor(options, callbacks());
    const a = await started();
    const lease = await p;
    expect(document.querySelectorAll('iframe[data-testid=xs-office-frame]')).toHaveLength(1);
    expect(a.iframe.parentElement).toBe(document.body);
    expect(a.iframe.getAttribute('aria-hidden')).toBe('true');
    expect(a.init.options.ui).toMatchObject({ titleRow: false, downloadButton: false });
    const slot = document.createElement('div');
    document.body.appendChild(slot);
    lease.show(slot);
    expect(a.iframe.dataset.shown).toBe('1');
    expect(a.iframe.hasAttribute('inert')).toBe(false);
    lease.release();
    expect(a.iframe.dataset.shown).toBe('0');
    expect(editorFrameState()).toBe('ready');
  });

  it('is reused for the next document (no second iframe, no second attach), and never moved', async () => {
    const p1 = acquireEditor(options, callbacks());
    const a = await started();
    const l1 = await p1;
    l1.release();
    const l2 = await acquireEditor(options, callbacks());
    expect(attached).toHaveLength(1);
    expect(l2.iframe).toBe(a.iframe);
    await l2.handle.load({ name: 'b.docx', bytes: new ArrayBuffer(1), version: 'v' });
    expect(a.handle.load).toHaveBeenCalledTimes(1);
  });

  it('a reused editor takes the keys again: focus goes to its key textarea, not just the frame', async () => {
    const slot = document.body.appendChild(document.createElement('div'));
    const p1 = acquireEditor(options, callbacks());
    const a = await started();
    const l1 = await p1;
    // the editor's page: gpui_web's hidden textarea takes the keys
    const doc = a.iframe.contentDocument!;
    // jsdom never loads the frame's src, so give it a page to hold the textarea
    if (!doc.documentElement) doc.appendChild(doc.createElement('html'));
    const body = doc.body ?? doc.documentElement!.appendChild(doc.createElement('body'));
    const keys = body.appendChild(doc.createElement('textarea'));
    const typed: string[] = [];
    keys.addEventListener('keydown', (e) => typed.push((e as KeyboardEvent).key));
    l1.show(slot);
    l1.focus();
    expect(doc.activeElement).toBe(keys);
    // Back to Files: hidden (inert); the textarea loses the focus
    l1.release();
    keys.blur();
    expect(doc.activeElement).not.toBe(keys);
    // the next New: the same editor, shown and focused
    const l2 = await acquireEditor(options, callbacks());
    l2.show(slot);
    l2.focus();
    expect(doc.activeElement).toBe(keys);
    doc.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    expect(typed).toEqual(['x']);
    l2.release();
    slot.remove();
  });

  it('delivers events and host calls to the current document only', async () => {
    const c1 = callbacks();
    const p1 = acquireEditor(options, c1);
    const a = await started();
    const l1 = await p1;
    const c2 = callbacks();
    const l2 = await acquireEditor(options, c2); // ends the first lease
    expect(l1.active).toBe(false);
    a.init.onEvent({ type: 'dirty', dirty: true });
    expect(c1.events.filter((e) => e.type === 'dirty')).toHaveLength(0);
    expect(c2.events).toContainEqual({ type: 'dirty', dirty: true });
    await a.init.host.saveFile({ bytes: new ArrayBuffer(1), baseVersion: 'v', trigger: 'user' });
    expect(c1.host.saveFile).not.toHaveBeenCalled();
    expect(c2.host.saveFile).toHaveBeenCalledTimes(1);
    await expect(l1.handle.load({ name: 'x', bytes: new ArrayBuffer(1), version: 'v' })).rejects.toThrow(/ended/);
    l1.handle.command?.('undo');
    expect(a.handle.command).not.toHaveBeenCalled();
    l2.handle.command?.('undo');
    expect(a.handle.command).toHaveBeenCalledWith('undo');
    l2.release();
    const r = await a.init.host.saveFile({ bytes: new ArrayBuffer(1), baseVersion: 'v', trigger: 'user' });
    expect(r).toMatchObject({ ok: false });
  });

  it('a released editor with unsaved changes is discarded; the next document gets a fresh one', async () => {
    const p1 = acquireEditor(options, callbacks());
    const a = await started();
    (await p1).release({ discard: true });
    expect(a.handle.destroy).toHaveBeenCalled();
    expect(a.iframe.isConnected).toBe(false);
    const p2 = acquireEditor(options, callbacks());
    const b = await started();
    await p2;
    expect(b.iframe).not.toBe(a.iframe);
  });

  it('an editor that fails to start rejects, and Try again starts a new one', async () => {
    const p1 = acquireEditor(options, callbacks());
    for (let i = 0; i < 50 && attached.length === 0; i++) await flush();
    seen = 1;
    attached[0].init.onEvent({ type: 'error', message: 'Could not start: no GPU' });
    await expect(p1).rejects.toThrow(/no GPU/);
    expect(editorFrameState()).toBe('broken');
    const p2 = acquireEditor(options, callbacks());
    await started();
    await expect(p2).resolves.toBeTruthy();
    expect(attached).toHaveLength(2);
  });

  it('an editor that reloads on its own (a crash) tells the document and is replaced', async () => {
    const c = callbacks();
    const p = acquireEditor(options, c);
    const a = await started();
    await p;
    a.iframe.dispatchEvent(new Event('load'));
    a.iframe.dispatchEvent(new Event('load'));
    expect(c.events).toContainEqual({ type: 'error', message: 'The editor stopped unexpectedly.' });
    expect(editorFrameState()).toBe('broken');
  });

  it('other options (another user, downloads now off) start another editor', async () => {
    const p1 = acquireEditor(options, callbacks());
    const a = await started();
    (await p1).release();
    const p2 = acquireEditor(buildEditorOptions({ userName: 'Rahul', downloadsOff: true }), callbacks());
    const b = await started();
    await p2;
    expect(b.iframe).not.toBe(a.iframe);
    expect(a.iframe.isConnected).toBe(false);
  });

  it('an aborted acquire (the document closed while the editor started) leaves the editor warm and unleased', async () => {
    const ac = new AbortController();
    const p = acquireEditor(options, callbacks(), ac.signal);
    ac.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await started();
    expect(editorFrameState()).toBe('ready');
  });

  it('prewarm starts it ahead, once', async () => {
    discardEditor();
    const nav = { connection: { effectiveType: '4g' }, deviceMemory: 8 } as unknown as Navigator;
    expect(prewarmEditor(options, nav)).toBe(true);
    expect(prewarmEditor(options, nav)).toBe(true);
    await flush(); await flush();
    expect(attached).toHaveLength(1);
  });

  it("warms where the editor will be shown (under the bar and the document header, full width), so showing it does not resize it", async () => {
    discardEditor();
    const nav = { connection: { effectiveType: '4g' }, deviceMemory: 8 } as unknown as Navigator;
    prewarmEditor(options, nav);
    await flush(); await flush();
    const s = attached[attached.length - 1].iframe.style;
    expect(s.left).toBe('0px');
    expect(s.width).toBe('100%');
    expect(s.top).toBe(`calc(var(--xs-bar-h, 0px) + ${XS_OFFICE_HEADER_H})`);
    expect(s.height).toBe(`calc(100% - var(--xs-bar-h, 0px) - (${XS_OFFICE_HEADER_H}))`);
    // As the browser computes it (a 900 px window, a 52 px bar, 36 px buttons): exactly the slot under
    // the 48 px header, top 100, 800 tall. The unbracketed sum made it 824 (the editor re-laid out at show).
    const px = (css: string) => {
      const vars: Record<string, number> = { '--xs-bar-h': 52, '--xs-ui-btn-h': 36 };
      const expr = css.replace(/^calc/, '').replace(/var\((--[\w-]+),\s*[^)]*\)/g, (_, n: string) => String(vars[n]))
        .replace(/100%/g, '900').replace(/px/g, '');
      expect(expr).toMatch(/^[\d\s+\-()]+$/);
      return Function(`return ${expr}`)() as number;
    };
    expect(px(s.top)).toBe(100);
    expect(px(s.height)).toBe(800);
  });

  it('warms again when the options changed since it was warmed (in idle time, not on the click), and marks the replacement', async () => {
    discardEditor();
    performance.clearMarks();
    const nav = { connection: { effectiveType: '4g' }, deviceMemory: 8 } as unknown as Navigator;
    prewarmEditor(buildEditorOptions({ userName: '', downloadsOff: false }), nav);
    await started();
    prewarmEditor(options, nav);
    await started();
    expect(attached).toHaveLength(2);
    const replaced = performance.getEntriesByName('xs-office:frame-replaced') as PerformanceMark[];
    expect(replaced).toHaveLength(1);
    expect(replaced[0].detail).toEqual(['user']);
    // The click finds it warm with the same options: no third editor.
    const lease = await acquireEditor(options, callbacks());
    expect(attached).toHaveLength(2);
    lease.release();
  });

  it('never replaces an editor that shows a document, or one a document is waiting for', async () => {
    discardEditor();
    const nav = { connection: { effectiveType: '4g' }, deviceMemory: 8 } as unknown as Navigator;
    const other = buildEditorOptions({ userName: 'Someone else', downloadsOff: false });
    const p = acquireEditor(options, callbacks());
    expect(prewarmEditor(other, nav)).toBe(true);
    await started();
    const lease = await p;
    expect(prewarmEditor(other, nav)).toBe(true);
    expect(attached).toHaveLength(1);
    expect(lease.active).toBe(true);
    lease.release();
  });

  it('marks when the editor frame starts and when it is ready (xs-office:frame-start / frame-ready), once each', async () => {
    discardEditor();
    performance.clearMarks();
    const nav = { connection: { effectiveType: '4g' }, deviceMemory: 8 } as unknown as Navigator;
    prewarmEditor(options, nav);
    expect(performance.getEntriesByName('xs-office:frame-start')).toHaveLength(1);
    expect(performance.getEntriesByName('xs-office:frame-ready')).toHaveLength(0);
    await started();
    await flush();
    expect(performance.getEntriesByName('xs-office:frame-ready')).toHaveLength(1);
    const lease = await acquireEditor(options, callbacks());
    lease.release();
    expect(performance.getEntriesByName('xs-office:frame-start')).toHaveLength(1);
    expect(performance.getEntriesByName('xs-office:frame-ready')).toHaveLength(1);
  });
});

describe('canPrewarm', () => {
  const nav = (o: object) => o as unknown as Navigator;
  it.each([
    [{ connection: { saveData: true } }, false],
    [{ connection: { effectiveType: '2g' } }, false],
    [{ connection: { effectiveType: 'slow-2g' } }, false],
    [{ deviceMemory: 2 }, false],
    [{ connection: { effectiveType: '4g' }, deviceMemory: 8 }, true],
    [{}, true],
  ])('%j -> %s', (n, want) => {
    expect(canPrewarm(nav(n))).toBe(want);
  });
});
