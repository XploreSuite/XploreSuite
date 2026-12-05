import type { IJMAPClient } from '@/lib/jmap/client-interface';
import { XS_JMAP_CAPABILITIES } from '@/lib/protocol-names';

/**
 * The server's own capability under its new name, then under its name before
 * the rename (lib/protocol-names.ts), then Inbuxa's registry.
 */
const MANAGEMENT_CAPABILITIES: readonly string[] = [...XS_JMAP_CAPABILITIES, 'urn:inbuxa:jmap:registry'];

/** One of MANAGEMENT_CAPABILITIES, as the account lists it (sent back in `using`). */
export type ManagementCapability = string;

/** Select from the authenticated account, never from another account or server-wide capabilities. */
export function getManagementCapability(
  client: Pick<IJMAPClient, 'getAccountId' | 'hasAccountCapability'>,
  accountId = client.getAccountId(),
): ManagementCapability | null {
  return MANAGEMENT_CAPABILITIES.find((capability) => client.hasAccountCapability?.(capability, accountId)) ?? null;
}
