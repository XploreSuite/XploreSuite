// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: when the first-run setup wizard shows. The WebUI decided it in
// AdminPanel: the schema is loaded, the account may see the bootstrap object
// (x:Bootstrap) and no section of the console is visible yet. The same rule
// drives both places it is reachable now: the console itself (which shows the
// wizard in place) and the /setup route (which sends a server that is already
// set up on to the console).

export type SetupDecision = 'loading' | 'wizard' | 'console';

export function decideSetup(input: {
  schemaLoaded: boolean;
  canViewBootstrap: boolean;
  visibleLayoutCount: number;
}): SetupDecision {
  if (!input.schemaLoaded) return 'loading';
  if (input.canViewBootstrap && input.visibleLayoutCount === 0) return 'wizard';
  return 'console';
}
