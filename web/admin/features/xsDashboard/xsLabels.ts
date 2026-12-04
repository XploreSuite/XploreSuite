/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The dashboard's labels that depend on an id (range, section, chart, metric, step). Each key is
// written out in full, never built from the id, so the catalog generator and the admin catalog
// test (admin/i18n/__tests__/catalog.test.ts) can see every key the dashboard asks for. The
// tables are typed by the ids, so a new range, section or chart without a label does not compile.

import type { TFunction } from '@admin/i18n';
import type { ChartId, SectionDef } from './catalogue';
import type { RangeId } from './types';

type Label = (t: TFunction) => string;

/** short: switcher; long: its screen-reader name; total/previous: counters; start: gauges. */
export type RangeText = 'short' | 'long' | 'total' | 'previous' | 'start';

const RANGE: Record<RangeId, Record<RangeText, Label>> = {
  '1h': {
    short: (t) => t('xsDash.range.short_1h'),
    long: (t) => t('xsDash.range.long_1h'),
    total: (t) => t('xsDash.range.total_1h'),
    previous: (t) => t('xsDash.range.previous_1h'),
    start: (t) => t('xsDash.range.start_1h'),
  },
  '24h': {
    short: (t) => t('xsDash.range.short_24h'),
    long: (t) => t('xsDash.range.long_24h'),
    total: (t) => t('xsDash.range.total_24h'),
    previous: (t) => t('xsDash.range.previous_24h'),
    start: (t) => t('xsDash.range.start_24h'),
  },
  '7d': {
    short: (t) => t('xsDash.range.short_7d'),
    long: (t) => t('xsDash.range.long_7d'),
    total: (t) => t('xsDash.range.total_7d'),
    previous: (t) => t('xsDash.range.previous_7d'),
    start: (t) => t('xsDash.range.start_7d'),
  },
};

export function rangeLabel(t: TFunction, range: RangeId, text: RangeText): string {
  return RANGE[range][text](t);
}

const SECTION: Record<SectionDef['id'], Label> = {
  mail: (t) => t('xsDash.section.mail'),
  queue: (t) => t('xsDash.section.queue'),
  security: (t) => t('xsDash.section.security'),
  connections: (t) => t('xsDash.section.connections'),
  health: (t) => t('xsDash.section.health'),
};

export function sectionTitle(t: TFunction, id: SectionDef['id']): string {
  return SECTION[id](t);
}

const CHART: Record<ChartId, Label> = {
  mailThroughput: (t) => t('xsDash.chartTitle.mailThroughput'),
  mailProblems: (t) => t('xsDash.chartTitle.mailProblems'),
  queueSize: (t) => t('xsDash.chartTitle.queueSize'),
  signIns: (t) => t('xsDash.chartTitle.signIns'),
  abuse: (t) => t('xsDash.chartTitle.abuse'),
  connections: (t) => t('xsDash.chartTitle.connections'),
  cpu: (t) => t('xsDash.chartTitle.cpu'),
  load: (t) => t('xsDash.chartTitle.load'),
  memory: (t) => t('xsDash.chartTitle.memory'),
  disk: (t) => t('xsDash.chartTitle.disk'),
};

export function chartTitle(t: TFunction, id: ChartId): string {
  return CHART[id](t);
}

// By metricKey(id): the metric id with its dots as underscores.
const METRIC: Record<string, Label> = {
  mail_received: (t) => t('xsDash.metric.mail_received'),
  mail_submitted: (t) => t('xsDash.metric.mail_submitted'),
  mail_delivered_local: (t) => t('xsDash.metric.mail_delivered_local'),
  mail_delivered_remote: (t) => t('xsDash.metric.mail_delivered_remote'),
  mail_deferred: (t) => t('xsDash.metric.mail_deferred'),
  mail_bounced: (t) => t('xsDash.metric.mail_bounced'),
  mail_rejected: (t) => t('xsDash.metric.mail_rejected'),
  spam_rejected: (t) => t('xsDash.metric.spam_rejected'),
  spam_junk: (t) => t('xsDash.metric.spam_junk'),
  auth_success: (t) => t('xsDash.metric.auth_success'),
  auth_failed: (t) => t('xsDash.metric.auth_failed'),
  security_banned: (t) => t('xsDash.metric.security_banned'),
  security_blocked: (t) => t('xsDash.metric.security_blocked'),
  queue_size: (t) => t('xsDash.metric.queue_size'),
  conn_smtp: (t) => t('xsDash.metric.conn_smtp'),
  conn_imap: (t) => t('xsDash.metric.conn_imap'),
  conn_pop3: (t) => t('xsDash.metric.conn_pop3'),
  conn_http: (t) => t('xsDash.metric.conn_http'),
  conn_sieve: (t) => t('xsDash.metric.conn_sieve'),
  conn_smtp_out: (t) => t('xsDash.metric.conn_smtp_out'),
  sys_cpu: (t) => t('xsDash.metric.sys_cpu'),
  sys_load1: (t) => t('xsDash.metric.sys_load1'),
  sys_mem_rss: (t) => t('xsDash.metric.sys_mem_rss'),
  sys_mem_total: (t) => t('xsDash.metric.sys_mem_total'),
  sys_disk_total: (t) => t('xsDash.metric.sys_disk_total'),
  sys_disk_free: (t) => t('xsDash.metric.sys_disk_free'),
  storage_used: (t) => t('xsDash.metric.storage_used'),
};

/** The metric's own label, or `fallback` (the server's label) for a metric the console doesn't know. */
export function metricLabelFor(t: TFunction, key: string, fallback: string): string {
  const label = Object.hasOwn(METRIC, key) ? METRIC[key] : undefined;
  return label ? label(t) : fallback;
}

// By bucket length in seconds; any other step is "per bucket".
const PER_STEP: Record<number, Label> = {
  60: (t) => t('xsDash.chart.per_60'),
  300: (t) => t('xsDash.chart.per_300'),
  1800: (t) => t('xsDash.chart.per_1800'),
};

export function perStepLabel(t: TFunction, step: number): string {
  const label = Object.hasOwn(PER_STEP, step) ? PER_STEP[step] : undefined;
  return label ? label(t) : t('xsDash.chart.perBucket');
}
