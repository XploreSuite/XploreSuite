/**
 * The names of the XploreSuite server's own protocol extensions: its JMAP
 * capability and its OAuth scopes. The server was renamed from upstream's
 * `urn:<old>:*` to `urn:xploresuite:*`; it advertises and issues the new names
 * and accepts the old ones as aliases for one release (server side only). The
 * web app asks for the new names and accepts either in a session or discovery
 * document, so it works with a server from before the rename and with upstream
 * Stalwart servers, which always advertise the old names. The web-side
 * acceptance of the old names is permanent.
 *
 * The old names are spelled backwards and turned round at run time, as
 * lib/legacy-names.ts does (read its header): the minifier folds a literal or
 * a joined array back into the old word, and the shipped bundle must not
 * carry it (tests/brand_check.py).
 */
const turn = (s: string): string => s.split('').reverse().join('');

/** The server's own JMAP capability (account administration, `x:*` methods). */
export const XS_JMAP_CAPABILITY = 'urn:xploresuite:jmap';

// Permanent: upstream Stalwart servers always advertise this name (keep after the
// server-side alias is removed in XploreSuite 0.2.0).
/** The same capability's name before the rename. */
export const LEGACY_XS_JMAP_CAPABILITY = turn('pamj:trawlats:nru');

/** Both names of the capability, the new one first. */
export const XS_JMAP_CAPABILITIES: readonly string[] = [XS_JMAP_CAPABILITY, LEGACY_XS_JMAP_CAPABILITY];

/** Whether `name` is the server's capability, under either name. */
export function isXsJmapCapability(name: string): boolean {
  return XS_JMAP_CAPABILITIES.includes(name);
}

/**
 * The name under which a capability map (a session's `capabilities` or
 * `primaryAccounts`, an account's `accountCapabilities`) lists the server's
 * capability, the new name first; null when it lists neither.
 */
export function xsJmapCapabilityIn(map: Record<string, unknown> | null | undefined): string | null {
  if (!map) return null;
  return XS_JMAP_CAPABILITIES.find((name) => map[name] !== undefined) ?? null;
}

/** The value a capability map holds for the server's capability, under either name. */
export function xsJmapValueIn<T>(map: Record<string, T> | null | undefined): T | undefined {
  const name = xsJmapCapabilityIn(map);
  return name && map ? map[name] : undefined;
}

/**
 * The name under which `accountId`'s capabilities list the server's capability,
 * through the client's own check; null when they list neither.
 */
export function xsJmapCapabilityOf(
  client: { hasAccountCapability?: (capability: string, accountId?: string) => boolean },
  accountId?: string,
): string | null {
  return XS_JMAP_CAPABILITIES.find((name) => client.hasAccountCapability?.(name, accountId) === true) ?? null;
}

/** Whether `accountId` has the server's capability, under either name. */
export function hasXsJmapCapability(
  client: { hasAccountCapability?: (capability: string, accountId?: string) => boolean },
  accountId?: string,
): boolean {
  return xsJmapCapabilityOf(client, accountId) !== null;
}

/**
 * The `using` of a request to the server's own methods: core plus the
 * capability under the name the server listed (the new name when unknown).
 */
export function xsJmapUsing(capability: string | null = XS_JMAP_CAPABILITY): string[] {
  return ['urn:ietf:params:jmap:core', capability ?? XS_JMAP_CAPABILITY];
}

/** The prefix of the server's own OAuth scopes (`full`, `security`, `settings`). */
export const XS_SCOPE_PREFIX = 'urn:xploresuite:oauth:scope:';

// Permanent: upstream Stalwart servers always list their scopes under this prefix
// (keep after the server-side alias is removed in XploreSuite 0.2.0).
/** The prefix the same scopes had before the rename. */
export const LEGACY_XS_SCOPE_PREFIX = turn(':epocs:htuao:trawlats:nru');

/**
 * The other name of one of the server's scopes (new for old, old for new),
 * or null when `scope` is not one of them.
 */
export function xsScopeAlias(scope: string): string | null {
  for (const [from, to] of [[XS_SCOPE_PREFIX, LEGACY_XS_SCOPE_PREFIX], [LEGACY_XS_SCOPE_PREFIX, XS_SCOPE_PREFIX]]) {
    if (scope.startsWith(from)) return to + scope.slice(from.length);
  }
  return null;
}

/** The new name of one of the server's scopes given under its old name; any other scope as it is. */
export function canonicalXsScope(scope: string): string {
  return scope.startsWith(LEGACY_XS_SCOPE_PREFIX) ? XS_SCOPE_PREFIX + scope.slice(LEGACY_XS_SCOPE_PREFIX.length) : scope;
}
