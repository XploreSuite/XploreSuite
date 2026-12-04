// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { TFunction } from '@admin/i18n';
import { metricKey, SECTIONS } from '../catalogue';
import { chartTitle, metricLabelFor, perStepLabel, rangeLabel, sectionTitle } from '../xsLabels';

// Echoes the key, so the tests see which key each label asks for.
const t = ((key: string) => `<${key}>`) as TFunction;

describe('dashboard labels', () => {
  it('asks for the range key that goes with the range and the text', () => {
    expect(rangeLabel(t, '24h', 'short')).toBe('<xsDash.range.short_24h>');
    expect(rangeLabel(t, '7d', 'previous')).toBe('<xsDash.range.previous_7d>');
    expect(rangeLabel(t, '1h', 'start')).toBe('<xsDash.range.start_1h>');
  });

  it('has a title for every section and chart the dashboard shows', () => {
    for (const section of SECTIONS) {
      expect(sectionTitle(t, section.id)).toBe(`<xsDash.section.${section.id}>`);
      for (const chart of section.charts) expect(chartTitle(t, chart.id)).toBe(`<xsDash.chartTitle.${chart.id}>`);
    }
  });

  it('labels every metric the sections use, and falls back to the server label for others', () => {
    const used = SECTIONS.flatMap((s) => [...s.cards.flatMap((c) => [c.metric, ...(c.of ? [c.of] : [])]), ...s.charts.flatMap((c) => c.metrics)]);
    for (const id of used) expect(metricLabelFor(t, metricKey(id), 'fallback')).toBe(`<xsDash.metric.${metricKey(id)}>`);
    expect(metricLabelFor(t, 'mail_new_thing', 'New thing')).toBe('New thing');
    expect(metricLabelFor(t, 'constructor', 'Odd id')).toBe('Odd id');
  });

  it('says per minute, 5 minutes or 30 minutes, and per bucket for any other step', () => {
    expect(perStepLabel(t, 60)).toBe('<xsDash.chart.per_60>');
    expect(perStepLabel(t, 1800)).toBe('<xsDash.chart.per_1800>');
    expect(perStepLabel(t, 900)).toBe('<xsDash.chart.perBucket>');
  });
});
