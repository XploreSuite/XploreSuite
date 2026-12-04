import { LEGACY_PREFIX } from '@/lib/legacy-names';

/**
 * The IndexedDB database of offline mode's outbox before the local store (lib/offline/migrate-legacy.ts).
 * Only ever read to move its outbox into the store, then deleted; it keeps the name older versions gave it.
 */
export const LEGACY_DB_NAME = `${LEGACY_PREFIX}-offline`;
