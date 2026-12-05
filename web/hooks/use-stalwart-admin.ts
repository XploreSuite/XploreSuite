"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/browser-navigation";
import { IS_LITE } from "@/lib/lite";
import { useLiteConsoleAdmin } from "@/lib/admin/lite-console-admin";
import { useAccountStore } from "@/stores/account-store";
import { useAuthStore } from "@/stores/auth-store";

/**
 * Whether one of the signed-in accounts may open the Stalwart admin console.
 * In "auto" mode the admin session is minted here as well, so /admin works
 * even after a full page navigation; in "password" mode the console asks for
 * it (#870).
 *
 * Every connected login is asked, each once it has connected. Asking only the
 * open account, once at mount, hid the console whenever the admin login was
 * not the open one: after a restart the other logins are restored in the
 * background, after the shell has rendered (#1532).
 */
export function useStalwartAdmin(): boolean {
  // Both hooks run in every build (each idles in the other's); IS_LITE is a build-time constant.
  const server = useServerStalwartAdmin();
  // Lite: the console's own rule, asked of Stalwart with the session's token (lib/admin/lite-console-admin.ts).
  const lite = useLiteConsoleAdmin();
  return IS_LITE ? lite : server;
}

/**
 * The server build's check: GET /api/admin/auth (app/api/admin/auth/route.ts checkStalwartAdmin, a
 * JMAP x:Tenant/query probe or the operator's admin account list). Since Stalwart 1.0.3 a
 * superuser's webmail token carries only the data scopes and the probe refuses it (#1611).
 */
function useServerStalwartAdmin(): boolean {
  const [isStalwartAdmin, setIsStalwartAdmin] = useState(false);
  // The cookie slots of the connected logins, as a string the effect can key on.
  const connectedSlots = useAccountStore((s) => s.accounts
    .filter((a) => a.isConnected && typeof a.cookieSlot === 'number')
    .map((a) => a.cookieSlot)
    .sort((a, b) => a - b)
    .join(','));
  // Bumped when the background restore is done. A login asked before its
  // sign-in context was written answers "no", so every login is asked again.
  const revision = useAuthStore((s) => s.connectedAccountsRevision);
  const asked = useRef(new Set<number>());
  const askedAtRevision = useRef(revision);
  // The login that answered "admin", and whether it signs this browser in to
  // the console by itself ("auto" mode).
  const admin = useRef<{ slot: number; autoLogin: boolean } | null>(null);

  useEffect(() => {
    // Lite asks Stalwart itself (useLiteConsoleAdmin).
    if (IS_LITE) return;
    const slots = connectedSlots ? connectedSlots.split(',').map(Number) : [];
    // A login that signed out is asked again should it, or another login in
    // its slot, sign in.
    for (const slot of [...asked.current]) {
      if (!slots.includes(slot)) asked.current.delete(slot);
    }
    // The admin login signed out: no console button. In "auto" mode the
    // console session came with that login, so it ends with it too.
    if (admin.current && !slots.includes(admin.current.slot)) {
      if (admin.current.autoLogin) apiFetch('/api/admin/auth', { method: 'DELETE' }).catch(() => {});
      admin.current = null;
      setIsStalwartAdmin(false);
    }
    if (admin.current) return;
    if (askedAtRevision.current !== revision) {
      askedAtRevision.current = revision;
      asked.current.clear();
    }
    for (const slot of slots) {
      if (asked.current.has(slot)) continue;
      asked.current.add(slot);
      const headers = { 'X-JMAP-Cookie-Slot': String(slot) };
      apiFetch('/api/admin/auth', { headers })
        .then(res => res.json())
        .then(data => {
          if (!data.stalwartAdmin || admin.current) return;
          // Signed out while the answer was on its way.
          if (!asked.current.has(slot)) return;
          admin.current = { slot, autoLogin: data.stalwartAutoLogin === true };
          setIsStalwartAdmin(true);
          if (!data.authenticated && data.stalwartAutoLogin === true) {
            apiFetch('/api/admin/auth', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...headers },
              body: JSON.stringify({ stalwartAuth: true }),
            }).catch(() => {});
          }
        })
        // Unanswered: ask this login again the next time the set changes.
        .catch(() => { asked.current.delete(slot); });
    }
  }, [connectedSlots, revision]);

  return isStalwartAdmin;
}
