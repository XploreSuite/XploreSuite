import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import type { Editor } from '@tiptap/core';

import { RichTextEditor } from '../rich-text-editor';

// The composer's editor registers each extension name once. Tiptap's core has a "textDirection"
// extension of its own; ours (text-direction.ts) has the same name, and with both on tiptap logged
// "Duplicate extension names found: ['textDirection']" in the console.

async function setup(content = '<p>Hello</p>') {
  let editor: Editor | null = null;
  render(<RichTextEditor content={content} onChange={() => {}} onEditorReady={(ed) => { editor = ed as unknown as Editor; }} />);
  await waitFor(() => expect(editor).not.toBeNull());
  return editor as unknown as Editor;
}

afterEach(() => vi.restoreAllMocks());

describe("the composer editor's extensions", () => {
  it('have unique names, and tiptap warns of no duplicate', async () => {
    const warn = vi.spyOn(console, 'warn');
    const editor = await setup();
    const names = editor.extensionManager.extensions.map((e) => e.name);
    const repeated = names.filter((n, i) => names.indexOf(n) !== i);
    expect(repeated).toEqual([]);
    expect(names.filter((n) => n === 'textDirection')).toHaveLength(1);
    expect(warn.mock.calls.flat().join(' ')).not.toMatch(/Duplicate extension names/);
  });

  it('keeps our per-block direction: "auto" by default, a pinned rtl or ltr round-trips', async () => {
    const editor = await setup('<p>Hello</p><p dir="rtl">שלום</p>');
    // The dir of each paragraph in the HTML the composer sends.
    const dirs = () => Array.from(new DOMParser().parseFromString(editor.getHTML(), 'text/html').querySelectorAll('p')).map((p) => p.getAttribute('dir'));
    expect(dirs()).toEqual(['auto', 'rtl']);

    editor.chain().setTextSelection(1).setTextDirection('rtl').run();
    expect(dirs()).toEqual(['rtl', 'rtl']);
    editor.chain().setTextSelection(1).setTextDirection('ltr').run();
    expect(dirs()).toEqual(['ltr', 'rtl']);
    editor.chain().setTextSelection(1).unsetTextDirection().run();
    expect(dirs()).toEqual(['auto', 'rtl']);
  });
});
