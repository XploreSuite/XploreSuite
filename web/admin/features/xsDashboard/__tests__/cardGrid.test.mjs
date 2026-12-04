/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// node --test web/admin/features/xs*/__tests__/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardGridLayout, columnsThatFit } from '../cardGrid.ts';
import { SECTIONS } from '../catalogue.ts';

const rowsOf = (count, columns) => {
  const rows = [];
  for (let left = count; left > 0; left -= columns) rows.push(Math.min(columns, left));
  return rows;
};

test('7 mail cards: never one card alone on a row beside a fuller one, except where it spans', () => {
  const expect = { 7: [7], 6: [4, 3], 5: [4, 3], 4: [4, 3], 3: [3, 3, 1], 2: [2, 2, 2, 1], 1: [1, 1, 1, 1, 1, 1, 1] };
  for (const [fits, rows] of Object.entries(expect)) {
    const { columns, lastSpans } = cardGridLayout(7, Number(fits));
    assert.deepEqual(rowsOf(7, columns), rows, `fits ${fits}`);
    assert.equal(lastSpans, rows.length > 1 && rows.at(-1) === 1 && columns > 1, `fits ${fits} spans`);
  }
  assert.equal(cardGridLayout(7, 12).columns, 7, 'more room than cards: one row');
});

test('every section balances its rows for every width', () => {
  for (const section of SECTIONS) {
    const n = section.cards.length;
    for (let fits = 1; fits <= 12; fits++) {
      const { columns, lastSpans } = cardGridLayout(n, fits);
      const rows = rowsOf(n, columns);
      assert.ok(columns <= Math.max(1, Math.min(n, fits)), `${section.id}: ${columns} columns fit in ${fits}`);
      assert.equal(rows.length, Math.ceil(n / Math.min(n, fits)), `${section.id} fits ${fits}: no extra row`);
      // the last row is at least half full, or its one card spans it
      const last = rows.at(-1);
      assert.ok(last >= Math.ceil(columns / 2) || lastSpans, `${section.id} fits ${fits}: rows ${rows}`);
      assert.equal(lastSpans, columns > 1 && last === 1, `${section.id} fits ${fits}: spans`);
    }
  }
});

test('6 cards go 3+3, 5 go 3+2, not 4+2 / 4+1', () => {
  assert.deepEqual(rowsOf(6, cardGridLayout(6, 4).columns), [3, 3]);
  assert.deepEqual(rowsOf(5, cardGridLayout(5, 4).columns), [3, 2]);
  assert.deepEqual(cardGridLayout(1, 5), { columns: 1, lastSpans: false });
  assert.deepEqual(cardGridLayout(0, 5), { columns: 1, lastSpans: false });
});

test('columnsThatFit counts the gaps between columns, and nothing for an unmeasured grid', () => {
  assert.equal(columnsThatFit(0, 160, 12), 0);
  assert.equal(columnsThatFit(Number.NaN, 160, 12), 0);
  assert.equal(columnsThatFit(160, 160, 12), 1);
  assert.equal(columnsThatFit(100, 160, 12), 1, 'narrower than one card: still one column');
  assert.equal(columnsThatFit(4 * 160 + 3 * 12, 160, 12), 4);
  assert.equal(columnsThatFit(4 * 160 + 3 * 12 - 1, 160, 12), 3);
  assert.equal(columnsThatFit(7 * 160 + 6 * 12, 160, 12), 7);
});
