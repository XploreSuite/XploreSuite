import { act, cleanup, render } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WindowControlsHost } from '@/components/layout/window-controls-host';
import { CONTROLS_ATTRIBUTE, CONTROLS_LEFT_ATTRIBUTE, DRAWER_LEFT_ATTRIBUTE, DRAWER_RIGHT_ATTRIBUTE, ROW_ATTRIBUTE, ROW_LEFT_ATTRIBUTE, ROW_LEFT_VAR, ROW_RIGHT_ATTRIBUTE, TITLEBAR_RIGHT_VAR, TITLEBAR_ROW_VAR, markWindowRows, readTitlebarArea, watchWindowRows } from '@/lib/window-controls-overlay';

class FakeOverlay extends EventTarget {
  visible = true;
  rect = { x: 0, y: 0, width: 867, height: 40 };
  getTitlebarAreaRect() {
    return this.rect;
  }
  change(next: Partial<FakeOverlay>) {
    Object.assign(this, next);
    this.dispatchEvent(new Event('geometrychange'));
  }
}

function installOverlay(overlay: FakeOverlay | undefined) {
  Object.defineProperty(navigator, 'windowControlsOverlay', { value: overlay, configurable: true });
}

const root = document.documentElement;
const rightInset = () => root.style.getPropertyValue(TITLEBAR_RIGHT_VAR);

afterEach(() => {
  cleanup();
  installOverlay(undefined);
  root.style.removeProperty(TITLEBAR_RIGHT_VAR);
  root.style.removeProperty(TITLEBAR_ROW_VAR);
  root.removeAttribute(CONTROLS_ATTRIBUTE);
  root.removeAttribute(CONTROLS_LEFT_ATTRIBUTE);
  root.removeAttribute(DRAWER_LEFT_ATTRIBUTE);
  root.removeAttribute(DRAWER_RIGHT_ATTRIBUTE);
});

describe('the window controls over the app', () => {
  const overlayAt = (x: number, width: number, height = 56) => {
    const fake = Object.assign(new EventTarget(), { visible: true, getTitlebarAreaRect: () => ({ x, y: 0, width, height }) });
    installOverlay(fake as never);
    return fake;
  };

  it('the root layout has no messages: the host there reads none, and no menu bar is drawn anywhere', () => {
    const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
    expect(read('components/layout/window-controls-host.tsx')).not.toContain('next-intl');
    expect(read('app/(main)/layout.tsx')).toContain('<WindowControlsHost />');
    for (const layout of ['app/(main)/layout.tsx', 'app/(main)/[locale]/layout.tsx', 'app/(main)/admin/layout.tsx']) {
      expect(read(layout)).not.toMatch(/WindowMenuBar/);
    }
  });

  it('does nothing without the API', () => {
    installOverlay(undefined);
    render(<WindowControlsHost />);
    expect(root.hasAttribute(CONTROLS_ATTRIBUTE)).toBe(false);
    expect(rightInset()).toBe('');
    expect(readTitlebarArea()).toBeNull();
  });

  it('does nothing when the overlay is there but hidden', () => {
    installOverlay(Object.assign(new EventTarget(), { visible: false, getTitlebarAreaRect: () => ({ x: 0, y: 0, width: 800, height: 56 }) }) as never);
    render(<WindowControlsHost />);
    expect(root.hasAttribute(CONTROLS_ATTRIBUTE)).toBe(false);
  });

  it('draws no row of its own: no title, no strip, nothing on the page at all', () => {
    overlayAt(0, window.innerWidth - 138);
    document.title = 'A subject - Bulwark';
    const { container } = render(<WindowControlsHost />);
    expect(container.innerHTML).toBe('');
    expect(document.body.textContent).not.toContain('A subject');
  });

  it('says how much room the controls take, on the right', () => {
    overlayAt(0, window.innerWidth - 138);
    render(<WindowControlsHost />);
    expect(root.hasAttribute(CONTROLS_ATTRIBUTE)).toBe(true);
    expect(rightInset()).toBe('138px');
    expect(root.style.getPropertyValue(TITLEBAR_ROW_VAR)).toBe('56px');
    expect(root.hasAttribute(CONTROLS_LEFT_ATTRIBUTE)).toBe(false);
  });

  it('and on the left, on macOS', () => {
    overlayAt(78, window.innerWidth - 78);
    render(<WindowControlsHost />);
    expect(rightInset()).toBe('0px');
    expect(root.hasAttribute(CONTROLS_LEFT_ATTRIBUTE)).toBe(true);
  });

  // mail-p2-16: the browser can send geometrychange while the page still has
  // its old width; the controls' share came out of that and stayed wrong.
  it('measures again with the new width once the window has resized', () => {
    const before = window.innerWidth;
    const fake = overlayAt(0, before - 137);
    render(<WindowControlsHost />);
    expect(rightInset()).toBe('137px');
    act(() => {
      (fake as unknown as { getTitlebarAreaRect: () => object }).getTitlebarAreaRect = () => ({ x: 0, y: 0, width: 800 - 137, height: 56 });
      fake.dispatchEvent(new Event('geometrychange'));
    });
    act(() => {
      Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true, writable: true });
      window.dispatchEvent(new Event('resize'));
    });
    try {
      expect(rightInset()).toBe('137px');
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: before, configurable: true, writable: true });
    }
  });

  it('follows geometrychange, and takes everything back when the overlay goes', () => {
    const fake = overlayAt(0, window.innerWidth - 138);
    render(<WindowControlsHost />);
    act(() => {
      (fake as unknown as { getTitlebarAreaRect: () => object }).getTitlebarAreaRect = () => ({ x: 0, y: 0, width: window.innerWidth - 100, height: 56 });
      fake.dispatchEvent(new Event('geometrychange'));
    });
    expect(rightInset()).toBe('100px');
    act(() => {
      (fake as unknown as { visible: boolean }).visible = false;
      fake.dispatchEvent(new Event('geometrychange'));
    });
    expect(root.hasAttribute(CONTROLS_ATTRIBUTE)).toBe(false);
    expect(rightInset()).toBe('');
  });

  describe('when the window changes size in one step', () => {
    const startWidth = window.innerWidth;
    const setWidth = (width: number) => Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
    afterEach(() => setWidth(startWidth));

    // As Chromium does it: geometrychange with the new rect while the page still has
    // its old width, then the page takes the new width and fires resize.
    const resizeTo = (fake: EventTarget, width: number) => act(() => {
      (fake as unknown as { getTitlebarAreaRect: () => object }).getTitlebarAreaRect = () => ({ x: 0, y: 0, width: width - 137, height: 56 });
      fake.dispatchEvent(new Event('geometrychange'));
      setWidth(width);
      window.dispatchEvent(new Event('resize'));
    });

    it('keeps the room for the controls after a maximise, a restore, a snap and a shrink', () => {
      setWidth(1366);
      const fake = overlayAt(0, 1366 - 137);
      render(<WindowControlsHost />);
      expect(rightInset()).toBe('137px');
      for (const width of [2048, 1366, 1024, 640, 1920]) {
        resizeTo(fake, width);
        expect(rightInset(), `at ${width} px`).toBe('137px');
      }
    });
  });

  // A drawer from the window's edge started under the controls' row on both sides,
  // so the rail's top icon showed above it, dimmed (usability test 2026-11-04).
  describe("a drawer from the window's edge", () => {
    const startWidth = window.innerWidth;
    const setWidth = (width: number) => Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
    afterEach(() => setWidth(startWidth));

    it('Windows and Linux: from the left it runs from the top, from the right it starts below the controls', () => {
      overlayAt(0, window.innerWidth - 138);
      render(<WindowControlsHost />);
      expect(root.hasAttribute(DRAWER_LEFT_ATTRIBUTE)).toBe(false);
      expect(root.getAttribute(DRAWER_RIGHT_ATTRIBUTE)).toBe('below');
    });

    it('macOS: from the left it runs from the top with its content below the traffic lights, from the right it runs from the top', () => {
      overlayAt(78, window.innerWidth - 78);
      render(<WindowControlsHost />);
      expect(root.getAttribute(DRAWER_LEFT_ATTRIBUTE)).toBe('inset');
      expect(root.hasAttribute(DRAWER_RIGHT_ATTRIBUTE)).toBe(false);
    });

    it('follows the window: too narrow for the drawer and the controls side by side, the left one goes below too, and back', () => {
      setWidth(1000);
      const fake = overlayAt(0, 1000 - 138);
      render(<WindowControlsHost />);
      expect(root.hasAttribute(DRAWER_LEFT_ATTRIBUTE)).toBe(false);
      const resizeTo = (width: number) => act(() => {
        (fake as unknown as { getTitlebarAreaRect: () => object }).getTitlebarAreaRect = () => ({ x: 0, y: 0, width: width - 138, height: 56 });
        fake.dispatchEvent(new Event('geometrychange'));
        setWidth(width);
        window.dispatchEvent(new Event('resize'));
      });
      // 85 % of 400 is 340, wider than 288; 400 - 138 = 262 leaves less than that.
      resizeTo(400);
      expect(root.getAttribute(DRAWER_LEFT_ATTRIBUTE)).toBe('below');
      resizeTo(1000);
      expect(root.hasAttribute(DRAWER_LEFT_ATTRIBUTE)).toBe(false);
    });

    it('the overlay going takes the marks with it', () => {
      const fake = overlayAt(0, window.innerWidth - 138);
      render(<WindowControlsHost />);
      act(() => {
        (fake as unknown as { visible: boolean }).visible = false;
        fake.dispatchEvent(new Event('geometrychange'));
      });
      expect(root.hasAttribute(DRAWER_RIGHT_ATTRIBUTE)).toBe(false);
    });

    it('the stylesheet: from the top with a band to drag by, below where marked, and the content inset under the traffic lights', () => {
      const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
      const rule = (selector: string) => {
        const at = css.indexOf(`${selector} {`);
        expect(at, selector).toBeGreaterThan(-1);
        return css.slice(at, css.indexOf('}', at));
      };
      expect(rule('html[data-window-controls]')).toMatch(/--drawer-top:\s*var\(--app-top-inset\);\s*--drawer-band:\s*var\(--titlebar-row-height\)/);
      const below = rule('html[data-window-controls][dir="rtl"][data-right-drawer="below"]');
      expect(css).toContain('html[data-window-controls]:not([dir="rtl"])[data-left-drawer="below"],');
      expect(below).toMatch(/--drawer-top:\s*max\(var\(--app-top-inset\), var\(--titlebar-row-height\)\);\s*--drawer-band:\s*0px/);
      expect(css).toContain('html[data-window-controls]:not([dir="rtl"])[data-left-drawer="inset"],');
      expect(rule('html[data-window-controls][dir="rtl"][data-right-drawer="inset"]')).toMatch(/--drawer-inset:\s*var\(--titlebar-row-height\)/);
      expect(rule('html[data-window-controls] [data-window-drawer]')).toMatch(/padding-top:\s*var\(--drawer-inset, 0px\)/);
      const band = rule('html[data-window-controls] [data-window-drawer]::before');
      expect(band).toMatch(/height:\s*var\(--drawer-band, 0px\)/);
      expect(band).toMatch(/pointer-events:\s*none/);
      expect(band).toMatch(/-webkit-app-region:\s*drag/);
    });
  });
});

describe('which rows hold the controls', () => {
  const W = window.innerWidth;
  const AREA = { x: 0, y: 0, width: W - 138, height: 56 };
  const row = (className: string, rect: { left: number; right: number; top?: number; height?: number }, parent: HTMLElement = document.body, attrs: Record<string, string> = {}) => {
    const el = document.createElement('div');
    el.className = className;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    const top = rect.top ?? 0;
    const height = rect.height ?? 56;
    el.getBoundingClientRect = () => ({ left: rect.left, right: rect.right, top, bottom: top + height, width: rect.right - rect.left, height, x: rect.left, y: top, toJSON: () => ({}) });
    parent.appendChild(el);
    return el;
  };

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('three panes: all are rows to drag by, and only the reader\'s toolbar makes room', () => {
    const sidebar = row('h-14', { left: 56, right: 300 });
    const list = row('h-14', { left: 300, right: 700 });
    const reader = row('h-14', { left: 700, right: W });
    markWindowRows(AREA);
    for (const el of [sidebar, list, reader]) expect(el.hasAttribute(ROW_ATTRIBUTE)).toBe(true);
    expect(sidebar.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(false);
    expect(list.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(false);
    expect(reader.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(true);
  });

  it('with no reader, the list\'s header is the one', () => {
    const list = row('h-14', { left: 300, right: W });
    markWindowRows(AREA);
    expect(list.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(true);
  });

  it('a row further down is no row of the window\'s', () => {
    const lower = row('h-14', { left: 0, right: W, top: 100 });
    markWindowRows(AREA);
    expect(lower.hasAttribute(ROW_ATTRIBUTE)).toBe(false);
    expect(lower.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(false);
  });

  it('a tall box at the top is a pane, unless it says otherwise', () => {
    const pane = row('h-14', { left: 0, right: W, height: 600 });
    const header = row('', { left: 0, right: W, height: 72 }, document.body, { 'data-window-top-row': '' });
    markWindowRows(AREA);
    expect(pane.hasAttribute(ROW_ATTRIBUTE)).toBe(false);
    expect(header.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(true);
  });

  it('the outermost box of a row takes it, not one inside it too', () => {
    const outer = row('h-14', { left: 0, right: W });
    const inner = row('h-14', { left: 0, right: W }, outer);
    markWindowRows(AREA);
    expect(outer.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(true);
    expect(inner.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(false);
  });

  it('macOS: the row under the traffic lights makes room on the left', () => {
    const sidebar = row('h-14', { left: 56, right: 300 });
    const list = row('h-14', { left: 300, right: W });
    markWindowRows({ x: 78, y: 0, width: W - 78, height: 56 });
    expect(sidebar.hasAttribute(ROW_LEFT_ATTRIBUTE)).toBe(true);
    expect(list.hasAttribute(ROW_LEFT_ATTRIBUTE)).toBe(false);
    expect(list.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(false);
  });

  it('macOS: a row right of the rail makes room only for the part of the traffic lights over it', () => {
    const sidebar = row('h-14', { left: 56, right: 300 });
    const list = row('h-14', { left: 300, right: W });
    markWindowRows({ x: 78, y: 0, width: W - 78, height: 56 });
    expect(sidebar.style.getPropertyValue(ROW_LEFT_VAR)).toBe('22px');
    expect(list.style.getPropertyValue(ROW_LEFT_VAR)).toBe('');
  });

  it('macOS: a row from the window\'s left edge makes room for all of the traffic lights', () => {
    const dialogRow = row('h-12', { left: 0, right: W });
    markWindowRows({ x: 78, y: 0, width: W - 78, height: 56 });
    expect(dialogRow.style.getPropertyValue(ROW_LEFT_VAR)).toBe('78px');
  });

  it('macOS: rounds the room to whole pixels', () => {
    const sidebar = row('h-14', { left: 55.6, right: 300 });
    markWindowRows({ x: 78, y: 0, width: W - 78, height: 56 });
    expect(sidebar.style.getPropertyValue(ROW_LEFT_VAR)).toBe('22px');
  });

  it('macOS: a row that moves right of the traffic lights loses its room', () => {
    const sidebar = row('h-14', { left: 56, right: 300 });
    const area = { x: 78, y: 0, width: W - 78, height: 56 };
    markWindowRows(area);
    expect(sidebar.style.getPropertyValue(ROW_LEFT_VAR)).toBe('22px');
    sidebar.getBoundingClientRect = () => ({ left: 120, right: 360, top: 0, bottom: 56, width: 240, height: 56, x: 120, y: 0, toJSON: () => ({}) });
    markWindowRows(area);
    expect(sidebar.hasAttribute(ROW_LEFT_ATTRIBUTE)).toBe(false);
    expect(sidebar.style.getPropertyValue(ROW_LEFT_VAR)).toBe('');
  });

  it('macOS: writing the room does not set off pass after pass', async () => {
    const sidebar = row('h-14', { left: 56, right: 300 });
    const measure = vi.spyOn(sidebar, 'getBoundingClientRect');
    const stop = watchWindowRows({ x: 78, y: 0, width: W - 78, height: 56 });
    expect(sidebar.style.getPropertyValue(ROW_LEFT_VAR)).toBe('22px');
    const settle = async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    await settle();
    const passes = measure.mock.calls.length;
    await settle();
    await settle();
    expect(measure.mock.calls.length).toBe(passes);
    // At most the one pass the first write sets off.
    expect(passes).toBeLessThanOrEqual(2);
    // A pass with nothing new leaves the style alone: a browser reports every write
    // to it, even of the same value, and that would run the next pass.
    const write = vi.spyOn(sidebar.style, 'setProperty');
    document.body.dispatchEvent(new Event('transitionend', { bubbles: true }));
    await settle();
    expect(measure.mock.calls.length).toBe(passes + 1);
    expect(write).not.toHaveBeenCalled();
    stop();
  });

  it('a mark goes when the row no longer lies there', () => {
    const reader = row('h-14', { left: 700, right: W });
    markWindowRows(AREA);
    expect(reader.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(true);
    reader.getBoundingClientRect = () => ({ left: 500, right: 800, top: 0, bottom: 56, width: 300, height: 56, x: 700, y: 0, toJSON: () => ({}) });
    markWindowRows(AREA);
    expect(reader.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(false);
  });

  it('a pane that finishes changing width, with nothing else changing, is noticed', async () => {
    const list = row('h-14', { left: 300, right: 700 });
    const stop = watchWindowRows(AREA);
    expect(list.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(false);
    list.getBoundingClientRect = () => ({ left: 300, right: W, top: 0, bottom: 56, width: W - 300, height: 56, x: 300, y: 0, toJSON: () => ({}) });
    document.body.dispatchEvent(new Event('transitionend', { bubbles: true }));
    await Promise.resolve();
    expect(list.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(true);
    stop();
  });

  it('a row that appears is marked before the next paint', async () => {
    const stop = watchWindowRows(AREA);
    const dialogRow = row('h-12', { left: 0, right: W });
    // A mutation callback, then a microtask: both ahead of any paint.
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(dialogRow.hasAttribute(ROW_RIGHT_ATTRIBUTE)).toBe(true);
    stop();
  });
});

describe('the page roots and the stylesheet', () => {
  const root = process.cwd();
  const css = readFileSync(join(root, 'app/globals.css'), 'utf8');

  it('keeps no row: the inset is 0, and the page roots are on the safe area alone', () => {
    expect(css).toMatch(/--titlebar-inset:\s*0px/);
    expect(css).toMatch(/--app-top-inset:\s*env\(safe-area-inset-top, 0px\)/);
    expect(css).not.toMatch(/--titlebar-inset:\s*env/);
  });

  it('takes the room from env(), so it holds from the first paint', () => {
    expect(css).toContain('--titlebar-right-inset: calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))');
    expect(css).toContain('--titlebar-left-inset: env(titlebar-area-x, 0px)');
  });

  it('does not key on the display-mode media query, which is false in Electron', () => {
    expect(css).not.toMatch(/display-mode:\s*window-controls-overlay/);
  });

  it('pads a row under the traffic lights by its own room, the window\'s inset where it has none', () => {
    expect(css).toMatch(/\[data-window-row-left\] \{\s*padding-left: calc\(var\(--window-row-left-inset, var\(--titlebar-left-inset\)\) \+ 0\.5rem\) !important;/);
  });

  it('drags by the app\'s own rows, and leaves what\'s clickable alone', () => {
    expect(css).toMatch(/:is\(\[data-window-row\], \[data-window-rail\]\) \{\s*app-region: drag;/);
    expect(css).toMatch(/\[contenteditable="true"\][\s\S]*?app-region: no-drag;/);
    expect(css).not.toContain('.window-title-bar');
  });

  function tsxFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (name === '__tests__' || name === 'node_modules') return [];
      return statSync(path).isDirectory() ? tsxFiles(path) : name.endsWith('.tsx') ? [path] : [];
    });
  }

  it('leaves no page root or top bar on the bare safe area, skeletons included', () => {
    const left = [...tsxFiles(join(root, 'components')), ...tsxFiles(join(root, 'app'))]
      .filter((path) => /pt-\[(?:calc\([^\]]*)?env\(safe-area-inset-top/.test(readFileSync(path, 'utf8')));
    expect(left).toEqual([]);
  });

  it('gives each skeleton the same top inset as the page it stands in for', () => {
    for (const file of ['components/boot-skeleton/shell.tsx', 'components/boot-skeleton/pro-skeleton.tsx', 'components/boot-skeleton/admin-skeleton.tsx', 'components/mail/mail-app.tsx']) {
      expect(readFileSync(join(root, file), 'utf8'), file).toContain('pt-[var(--app-top-inset)]');
    }
  });
});
