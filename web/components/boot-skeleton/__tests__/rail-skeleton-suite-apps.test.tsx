import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RailSkeleton } from '../shell';
import { DEFAULT_SWITCHER_APPS } from '@/components/ui/app-switcher';

// The rail's skeleton draws the slots the real rail (components/layout/navigation-rail.tsx) will:
// the top bar's app grid less Settings and Account, Tasks after Calendar, Admin among the apps.
// Each slot but Mail's is shown or hidden by what the last session's rail had (data-boot-rail,
// lib/boot-skeleton/hints.ts), so the rail doesn't jump when the real one takes over.

function dom(html: string) {
  const container = document.createElement('div');
  container.innerHTML = html;
  return container;
}
const classes = (el: Element | null | undefined) => (el?.getAttribute('class') ?? '').split(/\s+/);
const css = readFileSync(join(process.cwd(), 'app/boot-skeleton.css'), 'utf8');

const slots = (rail: HTMLElement) => [...rail.querySelectorAll<HTMLElement>('[data-sk-rail]')].map((el) => el.dataset.skRail);

describe('the rail skeleton', () => {
  it('draws the real rail\'s apps, in its order, with Settings in the foot', () => {
    const rail = dom(renderToString(<RailSkeleton active="mail" />));
    const grid = DEFAULT_SWITCHER_APPS.map((a) => a.id).filter((id) => id !== 'settings' && id !== 'account');
    const expected = grid.flatMap((id) => (id === 'calendar' ? ['calendar', 'tasks'] : [id]));
    expect(slots(rail)).toEqual([...expected, 'settings']);
  });

  it.each([
    ['calendar', 'boot-no-calendar:hidden'],
    ['contacts', 'boot-no-contacts:hidden'],
    ['files', 'boot-no-files:hidden'],
    ['docs', 'boot-no-office:hidden'],
    ['sheets', 'boot-no-office:hidden'],
    ['slides', 'boot-no-office:hidden'],
  ])('%s: drawn unless the last rail lacked it (%s)', (id, hide) => {
    const rail = dom(renderToString(<RailSkeleton active="mail" />));
    const slot = rail.querySelector(`[data-sk-rail="${id}"]`);
    expect(classes(slot)).toContain(hide);
    expect(classes(slot)).not.toContain('hidden');
  });

  it.each([
    ['tasks', 'boot-rail-tasks:flex'],
    ['admin', 'boot-rail-admin:flex'],
  ])('%s: drawn only when the last rail had it', (id, show) => {
    const rail = dom(renderToString(<RailSkeleton active="mail" />));
    expect(classes(rail.querySelector(`[data-sk-rail="${id}"]`))).toEqual(expect.arrayContaining(['hidden', show]));
  });

  it('draws the current app whatever the hints say (the admin panel\'s Admin)', () => {
    const rail = dom(renderToString(<RailSkeleton active="admin" />));
    const admin = rail.querySelector('[data-sk-rail="admin"]');
    expect(classes(admin)).not.toContain('hidden');
    expect(classes(admin)).toContain('bg-primary/10');
    // among the apps, not in the foot
    expect(admin?.parentElement).toBe(rail.querySelector('[data-sk-rail="mail"]')?.parentElement);
  });

  it('one hint, "docs", stands for Docs, Sheets and Slides', () => {
    expect(css).toMatch(/@custom-variant boot-no-office \(&:where\(\[data-boot-rail\]:not\(\[data-boot-rail~="docs"\]\) \*\)\);/);
  });
});
