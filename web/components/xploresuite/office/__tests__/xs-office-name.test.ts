// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest';
import { checkOfficeName, stemOf, useXsOfficeStore } from '../xs-office';
import { settledPending, withPendingRows } from '../xs-office-pending';
import type { FileResource } from '@/stores/file-store';

const rules = { forbiddenChars: '/', forbiddenNames: ['con', '.', '..'], maxNameBytes: 255 };

describe('checkOfficeName (header rename, File > Rename)', () => {
  it('keeps the extension whether or not it was typed', () => {
    expect(checkOfficeName('Plan', 'docx')).toEqual({ ok: true, name: 'Plan.docx' });
    expect(checkOfficeName('Plan.docx', 'docx')).toEqual({ ok: true, name: 'Plan.docx' });
    expect(checkOfficeName('Plan.DOCX', 'docx')).toEqual({ ok: true, name: 'Plan.docx' });
    // another extension does not change the format: it stays part of the name
    expect(checkOfficeName('Plan.xlsx', 'docx')).toEqual({ ok: true, name: 'Plan.xlsx.docx' });
  });

  it('trims and folds whitespace', () => {
    expect(checkOfficeName('  Q4   plan  ', 'xlsx')).toEqual({ ok: true, name: 'Q4 plan.xlsx' });
  });

  it.each([
    ['', 'Enter a name.'],
    ['   ', 'Enter a name.'],
    ['.docx', 'Enter a name.'],
    ['..', 'This name cannot be used.'],
    ['a/b', 'A name cannot contain /'],
    ['a\\b', 'A name cannot contain \\'],
    ['a:b?', 'A name cannot contain : ?'],
    ['bell\u0007', 'The name has a character that cannot be used.'],
    ['ends.', 'A name cannot end with a dot.'],
    ['con', 'This name is reserved. Choose another.'],
  ])('refuses %j', (input, message) => {
    expect(checkOfficeName(input, 'docx', { rules })).toEqual({ ok: false, message });
  });

  it('refuses a name over the byte limit (UTF-8)', () => {
    expect(checkOfficeName('ä'.repeat(130), 'docx', { rules }).ok).toBe(false);
    expect(checkOfficeName('a'.repeat(200), 'docx', { rules }).ok).toBe(true);
  });

  it('refuses another file\'s name in the folder (case-insensitive), not its own', () => {
    const siblings = ['Report.docx', 'Plan.docx'];
    expect(checkOfficeName('report', 'docx', { siblings, current: 'Plan.docx' })).toEqual({ ok: false, message: 'There is already a file named report.docx here.' });
    expect(checkOfficeName('PLAN', 'docx', { siblings, current: 'Plan.docx' })).toEqual({ ok: true, name: 'PLAN.docx' });
  });

  it('stemOf', () => {
    expect(stemOf('a.b.docx')).toBe('a.b');
    expect(stemOf('noext')).toBe('noext');
  });
});

describe('the office store: one create per click', () => {
  beforeEach(() => useXsOfficeStore.setState({ target: null, creating: false, pending: [] }));

  it('a second New while the first is being made is ignored', () => {
    const { open } = useXsOfficeStore.getState();
    open({ mode: 'new', ext: 'docx', name: 'Untitled document.docx', parentStoreId: null });
    const first = useXsOfficeStore.getState().target;
    open({ mode: 'new', ext: 'docx', name: 'Untitled document.docx', parentStoreId: null });
    expect(useXsOfficeStore.getState().target).toBe(first);
    expect(first && first.mode === 'new' && first.requestId).toBeTruthy();
    useXsOfficeStore.getState().setCreating(false);
    open({ mode: 'new', ext: 'xlsx', name: 'Untitled spreadsheet.xlsx', parentStoreId: null });
    expect(useXsOfficeStore.getState().target).not.toBe(first);
  });

  it('closing ends the create guard; a pending row id never opens', () => {
    const s = useXsOfficeStore.getState();
    s.open({ mode: 'new', ext: 'docx', name: 'a.docx', parentStoreId: null });
    s.close();
    expect(useXsOfficeStore.getState().creating).toBe(false);
    s.open({ mode: 'open', storeId: 'xs-pending:1' });
    expect(useXsOfficeStore.getState().target).toBeNull();
  });
});

describe('pending rows in Files', () => {
  const res = (id: string, name: string): FileResource => ({
    id, name, serverName: name, isDirectory: false, contentType: '', contentLength: 1, lastModified: '', blobId: 'b', parentId: null,
  });

  it('adds a "Creating…" row in its folder only, with the name the server will give on a clash', () => {
    const pending = [
      { requestId: 'r1', name: 'Untitled document.docx', ext: 'docx' as const, parentStoreId: null, startedAt: 0 },
      { requestId: 'r2', name: 'Elsewhere.docx', ext: 'docx' as const, parentStoreId: 'P', startedAt: 0 },
    ];
    const rows = withPendingRows([res('1', 'Untitled document.docx')], pending, null);
    expect(rows.map((r) => [r.id, r.name])).toEqual([['1', 'Untitled document.docx'], ['xs-pending:r1', 'Untitled document (2).docx']]);
  });

  it('a made file shows as its real row until the listing has it; then the entry is settled', () => {
    const pending = [{ requestId: 'r1', name: 'a.docx', ext: 'docx' as const, parentStoreId: null, startedAt: 1000, created: { storeId: 'N1', name: 'a.docx', size: 9, blobId: 'B' } }];
    const before = withPendingRows([], pending, null, 2000);
    expect(before.map((r) => r.id)).toEqual(['N1']);
    expect(settledPending([], pending, 2000)).toEqual([]);
    const listed = [res('N1', 'a.docx')];
    expect(withPendingRows(listed, pending, null)).toBe(listed);
    expect(settledPending(listed, pending, 2000)).toEqual(['r1']);
    expect(settledPending([], pending, 1000 + 61_000)).toEqual(['r1']);
  });

  it('returns the same array when nothing is pending', () => {
    const r = [res('1', 'x')];
    expect(withPendingRows(r, [], null)).toBe(r);
  });
});
