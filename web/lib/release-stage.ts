// SPDX-License-Identifier: AGPL-3.0-only

/** The release stage a semver pre-release names: the "Alpha" / "Beta" / "RC" marker beside the version. */
export type ReleaseStage = 'alpha' | 'beta' | 'rc';

const STAGES: readonly ReleaseStage[] = ['alpha', 'beta', 'rc'];

/**
 * The stage of a version from its pre-release part ("0.1.0-alpha.1" → "alpha", "2.0.0-rc.1" → "rc"),
 * or null for a stable version, one that isn't semver, or a pre-release that names no known stage
 * ("1.0.0-fork"). Build metadata ("+abc") is ignored; a leading "v" is allowed.
 */
export function releaseStage(version: string | null | undefined): ReleaseStage | null {
  const m = /^v?\d+\.\d+\.\d+-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)(?:\+[0-9A-Za-z.-]+)?$/.exec(String(version ?? '').trim());
  if (!m) return null;
  const id = m[1].split('.')[0].toLowerCase();
  return (STAGES as readonly string[]).includes(id) ? (id as ReleaseStage) : null;
}
