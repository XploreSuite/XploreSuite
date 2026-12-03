/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetchJson } from '@admin/services/api';
import type { OpsInfo, RangeId, SeriesResponse } from './types';

export const AUTO_REFRESH_MS = 30_000;
const INFO_REFRESH_MS = 5 * 60_000;

export const xsOpsKeys = {
  all: ['xs', 'ops'] as const,
  info: ['xs', 'ops', 'info'] as const,
  series: (range: RangeId, node: string) => ['xs', 'ops', 'series', range, node] as const,
};

export function useOpsInfo(autoRefresh: boolean) {
  return useQuery({
    queryKey: xsOpsKeys.info,
    queryFn: ({ signal }) => apiFetchJson<OpsInfo>('/api/xs/ops/info', { signal }),
    staleTime: 60_000,
    refetchInterval: autoRefresh ? INFO_REFRESH_MS : false,
  });
}

export function useMetricSeries(range: RangeId, node: string, enabled: boolean, autoRefresh: boolean) {
  return useQuery({
    queryKey: xsOpsKeys.series(range, node),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ range, node });
      return apiFetchJson<SeriesResponse>(`/api/xs/metrics/series?${params.toString()}`, { signal });
    },
    enabled,
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    refetchInterval: autoRefresh ? AUTO_REFRESH_MS : false,
    refetchIntervalInBackground: false,
  });
}
