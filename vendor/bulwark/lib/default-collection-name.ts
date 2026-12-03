/**
 * Stalwart names the calendar and address book it creates for a new account
 * "Stalwart Calendar (<address>)" and "Stalwart Address Book (<address>)"
 * (registry defaults, 0.16 and 1.0). Settings show those as plain "Calendar"
 * and "Contacts" in the user's language, the way the sidebar shows "Sent"
 * instead of the server's folder name. A name the user chose stays as it is.
 */

// XploreSuite: our server names them "Calendar (<address>)" / "Address Book (<address>)" (or with the
// brand name in front); accounts created before the rebrand keep the upstream "Stalwart …" names.
import { XS_NAME } from "@/components/xploresuite/xs-brand.generated";
const BRAND_RE = XS_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PREFIX = `(?:Stalwart |${BRAND_RE} )?`;
const SERVER_DEFAULT_NAMES = {
  calendar: new RegExp(`^${PREFIX}Calendar(?: \\([^()]*\\))?$`),
  addressBook: new RegExp(`^${PREFIX}Address Book(?: \\([^()]*\\))?$`),
} as const;

export type DefaultCollectionKind = keyof typeof SERVER_DEFAULT_NAMES;

export function isServerDefaultCollectionName(name: string | undefined, kind: DefaultCollectionKind): boolean {
  return !!name && SERVER_DEFAULT_NAMES[kind].test(name.trim());
}

/** The name to show: `plainName` for the server's own default name, else the collection's name. */
export function collectionDisplayName(name: string, kind: DefaultCollectionKind, plainName: string): string {
  return isServerDefaultCollectionName(name, kind) ? plainName : name;
}

/**
 * The name to show for a collection anywhere in the app: the plain name for the
 * user's own default one, and for a colleague's shared default the plain name with
 * whose it is ("Calendar (bob@example.org)"), so two of them stay apart.
 */
export function collectionLabel(
  collection: { name: string; isShared?: boolean },
  kind: DefaultCollectionKind,
  plainName: string,
): string {
  const { name } = collection;
  if (!isServerDefaultCollectionName(name, kind)) return name;
  if (!collection.isShared) return plainName;
  const owner = /\(([^()]*)\)\s*$/.exec(name.trim())?.[1];
  return owner ? `${plainName} (${owner})` : plainName;
}
