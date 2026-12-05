// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blankTemplate, prefetchBlankTemplates, resetBlankTemplatesForTest } from '../xs-office-templates';

const zip = (n = 300) => { const b = new Uint8Array(n); b[0] = 0x50; b[1] = 0x4b; return b.buffer; };
const respond = (files: Record<string, ArrayBuffer | number>) => vi.fn(async (url: string) => {
  const name = String(url).split('/').pop()!;
  const v = files[name];
  if (v === undefined) return new Response(null, { status: 404 });
  if (typeof v === 'number') return new Response(null, { status: v });
  return new Response(v, { status: 200 });
}) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

beforeEach(() => resetBlankTemplatesForTest());

describe('blank templates', () => {
  it('fetches once and hands out copies', async () => {
    const f = respond({ 'blank.xlsx': zip() });
    const a = await blankTemplate('xlsx', f, false);
    const b = await blankTemplate('xlsx', f, false);
    expect(a).not.toBe(b);
    expect(a?.byteLength).toBe(300);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('null when the bundle has none, or answers with a page that is not a zip', async () => {
    expect(await blankTemplate('pptx', respond({}), false)).toBeNull();
    expect(await blankTemplate('docx', respond({ 'blank.docx': new TextEncoder().encode('<html>'.repeat(60)).buffer }), false)).toBeNull();
  });

  it('a failed fetch is tried again next time', async () => {
    const f = respond({ 'blank.docx': 503 });
    await expect(blankTemplate('docx', f, false)).rejects.toThrow(/503/);
    await expect(blankTemplate('docx', respond({ 'blank.docx': zip() }), false)).resolves.not.toBeNull();
  });

  it('Letter regions get blank-letter.docx, falling back to blank.docx', async () => {
    const f = respond({ 'blank-letter.docx': zip(400), 'blank.docx': zip(300) });
    expect((await blankTemplate('docx', f, true))?.byteLength).toBe(400);
    expect((await blankTemplate('docx', f, false))?.byteLength).toBe(300);
    resetBlankTemplatesForTest();
    expect((await blankTemplate('docx', respond({ 'blank.docx': zip(300) }), true))?.byteLength).toBe(300);
    // spreadsheets and presentations have one blank
    expect((await blankTemplate('xlsx', respond({ 'blank.xlsx': zip(310) }), true))?.byteLength).toBe(310);
  });

  it('the background prefetch fetches the Letter blank for a Letter user, and only A4 otherwise', async () => {
    const asked: string[] = [];
    const f = (async (url: string) => {
      asked.push(String(url).split('/').pop()!);
      return new Response(zip(300), { status: 200 });
    }) as unknown as typeof fetch;
    prefetchBlankTemplates(f, true);
    await new Promise((r) => setTimeout(r, 0));
    expect(asked).toContain('blank-letter.docx');
    expect(asked).not.toContain('blank.docx');
    resetBlankTemplatesForTest();
    asked.length = 0;
    prefetchBlankTemplates(f, false);
    await new Promise((r) => setTimeout(r, 0));
    expect(asked).toContain('blank.docx');
    expect(asked).not.toContain('blank-letter.docx');
  });
});
