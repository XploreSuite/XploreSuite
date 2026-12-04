/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The stat-card rows of a dashboard section, balanced: an auto-fill grid put the 7th mail card
// ("Rejected") alone on a second row whenever 4 to 6 cards fit across. The column count is
// instead the smallest that still needs no more rows than fit, so the rows hold as even a number
// of cards as a grid of equal columns can (7 -> 7, 4+3, 3+3+1, 2+2+2+1, 1 each), and a card left
// alone on the last row spans it.

import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/** A card's narrowest width, in rem (the label, a 6-digit value and the change line fit). */
export const CARD_MIN_REM = 10;

export interface CardGridLayout {
  /** Columns of the grid. */
  columns: number;
  /** Whether the last card is alone on its row (and spans it). */
  lastSpans: boolean;
}

/**
 * The layout of `count` cards when at most `fits` columns fit across (fits >= 1).
 * columns = ceil(count / rows), rows = ceil(count / min(count, fits)).
 */
export function cardGridLayout(count: number, fits: number): CardGridLayout {
  const n = Math.max(0, Math.floor(count));
  const most = Math.max(1, Math.min(n, Math.floor(fits)));
  if (n <= 1) return { columns: 1, lastSpans: false };
  const rows = Math.ceil(n / most);
  const columns = Math.ceil(n / rows);
  return { columns, lastSpans: columns > 1 && n % columns === 1 };
}

/** How many columns of at least `minPx` fit in `widthPx` with `gapPx` between them. */
export function columnsThatFit(widthPx: number, minPx: number, gapPx: number): number {
  if (!(widthPx > 0) || !(minPx > 0)) return 0;
  return Math.max(1, Math.floor((widthPx + Math.max(0, gapPx)) / (minPx + Math.max(0, gapPx))));
}

/**
 * Measures the grid element and returns its style (grid-template-columns) and whether the last
 * card spans its row. Until the element has a width (first render, no layout engine) the style
 * is empty and the grid's own auto-fill class applies.
 */
export function useCardGrid(ref: RefObject<HTMLElement | null>, count: number): { style: CSSProperties; lastSpans: boolean } {
  const [fits, setFits] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const css = getComputedStyle(el);
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const gap = parseFloat(css.columnGap) || 0;
      const next = columnsThatFit(el.clientWidth, CARD_MIN_REM * rootPx, gap);
      setFits((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  if (fits < 1) return { style: {}, lastSpans: false };
  const { columns, lastSpans } = cardGridLayout(count, fits);
  return { style: { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }, lastSpans };
}
