// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * XploreSuite: whether this build carries direct Web Push (lib/xploresuite/direct-push.ts),
 * where the mail server itself sends the notifications (RFC 8620 PushSubscription with the
 * browser's own endpoint, RFC 8291 encryption, RFC 8292 VAPID) instead of a push relay.
 *
 * On by default in the Stalwart Application build (the XploreSuite webmail), like
 * XS_DIRECT_SIGN_IN; NEXT_PUBLIC_XS_DIRECT_PUSH=0 switches it off there, =1 switches it on in
 * any other build. Off, the build behaves exactly like upstream Bulwark: the service worker is
 * public/sw.js and push needs a relay.
 *
 * No imports on purpose: lib/app-update.ts and lib/web-push.ts read this at load, and tests
 * that replace lib/lite with a partial mock must not break on it. The Lite checks below mirror
 * lib/lite.ts (IS_LITE_STALWART, getLiteMount).
 */

const flag = process.env.NEXT_PUBLIC_XS_DIRECT_PUSH;
const liteStalwart = process.env.NEXT_PUBLIC_BULWARK_LITE === '1' && process.env.NEXT_PUBLIC_LITE_TARGET === 'stalwart';

export const XS_DIRECT_PUSH: boolean = flag === '1' || (liteStalwart && flag !== '0');

/** The service worker file: public/xs-sw.js handles direct pushes and then loads public/sw.js. */
export const XS_SERVICE_WORKER_FILE = 'xs-sw.js';

/**
 * The runtime mount prefix of a Stalwart-hosted Lite bundle ('' at the root or elsewhere), as
 * the entry document set it before any chunk ran (lib/lite.ts LITE_MOUNT_GLOBAL).
 */
export function xsLiteMount(): string {
  if (!liteStalwart || typeof window === 'undefined') return '';
  const mount = (window as unknown as Record<string, unknown>).__XPLORESUITE_LITE_MOUNT__;
  return typeof mount === 'string' && /^(\/[A-Za-z0-9._~-]+)?$/.test(mount) ? mount : '';
}
