/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { QueryClient, type QueryKey } from '@tanstack/react-query';
import { resolveAccountId, type AccountSelection } from '@admin/services/jmap/client';
import { isRetryableError } from '@admin/services/errors';
import { useAuthStore } from '@admin/stores/authStore';
import { jmapKeys } from '@admin/data/keys';

export const MAX_QUERY_RETRIES = 2;
export const DEFAULT_STALE_TIME = 30_000;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < MAX_QUERY_RETRIES && isRetryableError(error);
}

function accountChanged(key: QueryKey, prev: AccountSelection, next: AccountSelection): boolean {
  const objectType = key[1];
  if (typeof objectType !== 'string') return true;
  return resolveAccountId(objectType, prev) !== resolveAccountId(objectType, next);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_STALE_TIME,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: shouldRetry,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryClient = createQueryClient();

export function bindQueryClientToAuth(client: QueryClient): () => void {
  return useAuthStore.subscribe((state, prev) => {
    // XploreSuite: the console holds no token; a reset session (sign-out, expiry) clears the cache.
    if (prev.primaryAccountId !== null && state.primaryAccountId === null) {
      client.clear();
      return;
    }
    if (prev.activeAccountId !== null && state.activeAccountId !== prev.activeAccountId) {
      void client.resetQueries({
        queryKey: jmapKeys.all,
        predicate: (query) => accountChanged(query.queryKey, prev, state),
      });
    }
  });
}
