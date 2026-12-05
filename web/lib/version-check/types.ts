// Update-status payload returned by the version server. Mirrors
// repos/dashboard/version-server/src/registry.ts LookupResult.

/** Why update checks are off: nothing is asked. */
export type UpdateCheckOff = 'disabled-by-env' | 'no-endpoint' | 'no-third-party-traffic';

export type UpdateSeverity = 'normal' | 'security' | 'deprecated' | 'none' | 'unknown';

export interface UpdateStatus {
  schema: 1;
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  severity: UpdateSeverity;
  url: string | null;
  advisory: string | null;
  checkedAt: string;
}

export interface VersionCheckStateFile {
  endpoint: string;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  nextScheduledAt: string | null;
  status: UpdateStatus | null;
  /**
   * With a shared store only: the last status per running version, so
   * replicas on two versions during a rolling update each keep their own.
   */
  statuses?: Record<string, UpdateStatus>;
}

// No default release endpoint: the check runs only once BULWARK_UPDATE_CHECK_URL or the
// admin sets one (startScheduler() does nothing without an endpoint).
export const DEFAULT_VERSION_ENDPOINT = '';
