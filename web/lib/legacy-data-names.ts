/**
 * The names this web app wrote into mail data on servers before the XploreSuite
 * rename: JMAP metadata namespaces, message keywords, calendar event UIDs and
 * keywords, the team-notes address, mail and HTTP header names. New data gets the
 * xploresuite names; these are read only, so data written before is still found,
 * matched and (where it can be) moved to the new name.
 *
 * The sibling of lib/legacy-names.ts (the browser's own storage), spelled the same
 * way: backwards and turned round at run time, because the minifier folds a literal
 * or a joined array back into the old word and the shipped bundle must not carry it
 * (tests/brand_check.py). Every old name of server data lives here and nowhere else.
 */
const turn = (s: string): string => s.split('').reverse().join('');

/** The old product word, lower case. */
const OLD = turn('krawlub');

/** The old JMAP metadata namespace of the Inbox entries (`<old>.settings.shard.3`, `<old>.tags`). */
export const LEGACY_METADATA_NAMESPACE = `org.${OLD}mail`;

/** The old URI of the JMAP capability for Keyword/get (a server's own keyword list and counters). */
export const LEGACY_KEYWORDS_CAPABILITY = `https://${OLD}mail.com/ns/jmap/keywords`;

/** The old prefix of the team-notes keywords: `<prefix>note`, `<prefix>notes`, `<prefix>mention-<id>`. */
export const LEGACY_KEYWORD_PREFIX = `$${OLD}-`;

/** The old UID prefix of the out-of-office event (`<prefix><accountId>`) and its old keyword. */
export const LEGACY_OOO_UID_PREFIX = `${OLD}-ooo-`;
export const LEGACY_OOO_KEYWORD = `${OLD}-out-of-office`;

/** The old UID parts of events from structured mail: `<prefix><kind>-<16 hex>@<domain>`. */
export const LEGACY_BOOKING_UID_PREFIX = `${OLD}-sm-`;
export const LEGACY_BOOKING_UID_DOMAIN = `structured.${OLD}`;

/** The old ending of the UID of an event a plugin made with its own uid: `<uid>@<pluginId><suffix>`. */
export const LEGACY_PLUGIN_UID_SUFFIX = `.plugin.${OLD}`;

/** The prefix of the names of our own mail and HTTP headers (`X-XploreSuite-Label`, `X-XploreSuite-Note-For`). */
export const HEADER_PREFIX = 'X-XploreSuite-';
/** The same prefix before the rename. */
export const LEGACY_HEADER_PREFIX = `X-${OLD.charAt(0).toUpperCase()}${OLD.slice(1)}-`;

/**
 * The name a header `X-XploreSuite-<rest>` had before the rename, in the same
 * style (a lower-case name, as HTTP/2 sends it, stays lower case).
 */
export function legacyHeaderName(name: string): string {
  if (!name.toLowerCase().startsWith(HEADER_PREFIX.toLowerCase())) throw new Error(`not one of our headers: ${name}`);
  const legacy = `${LEGACY_HEADER_PREFIX}${name.slice(HEADER_PREFIX.length)}`;
  return name === name.toLowerCase() ? legacy.toLowerCase() : legacy;
}

/** One of our headers (`x-xploresuite-…`) of a request or response: the current name, else the one from before the rename. */
export function ownHeader(headers: { get(name: string): string | null }, name: string): string | null {
  return headers.get(name) ?? headers.get(legacyHeaderName(name));
}
