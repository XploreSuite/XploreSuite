// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: whether an admin API error means "this account may not use the
// console" (the server answered 403 Forbidden), as opposed to an expired
// session (401, handled by services/api.ts) or a network / server failure
// (retryable, shown with a Retry button).
import { ApiError } from '@admin/services/errors';

export function isAccessDenied(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}
