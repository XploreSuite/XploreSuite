/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { LEGACY_CONSOLE_PREFIX } from '@/lib/legacy-names';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// XploreSuite: the console has no sign-in of its own. Tokens belong to the web
// app's session (stores/auth-store.ts, read through lib/admin-bridge/web-session.ts);
// this store keeps only the console's session data: the accounts the JMAP
// session lists, the API URL, the server's limits and the active account.

export interface AccountInfo {
  name: string;
  isPersonal: boolean;
  hasManagement: boolean;
}

export interface AuthState {
  accounts: Record<string, AccountInfo>;
  primaryAccountId: string | null;
  activeAccountId: string | null;
  apiUrl: string | null;
  maxObjectsInGet: number;
  maxObjectsInSet: number;
  /** The web session could not be renewed while the console used it: sign in again. */
  sessionExpired: boolean;

  setSession: (
    accounts: Record<string, AccountInfo>,
    primaryAccountId: string,
    apiUrl: string,
    maxObjectsInGet?: number,
    maxObjectsInSet?: number,
  ) => void;
  switchAccount: (accountId: string) => void;
  logout: () => void;
  expireSession: () => void;
}

/** sessionStorage key the WebUI kept its tokens under; cleared on load (XploreSuite). */
export const LEGACY_AUTH_STORAGE_KEY = `${LEGACY_CONSOLE_PREFIX}-auth`;
const STORAGE_KEY = 'xs-admin-session';

function sessionStore(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// Tokens an older console build left in this tab are not used by anything any more.
try {
  sessionStore()?.removeItem(LEGACY_AUTH_STORAGE_KEY);
} catch {
  /* storage unavailable */
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accounts: {},
      primaryAccountId: null,
      activeAccountId: null,
      apiUrl: null,
      maxObjectsInGet: 500,
      maxObjectsInSet: 500,
      sessionExpired: false,

      setSession: (accounts, primaryAccountId, apiUrl, maxObjectsInGet, maxObjectsInSet) => {
        const current = get().activeAccountId;
        set({
          accounts,
          primaryAccountId,
          activeAccountId: current && accounts[current] ? current : primaryAccountId,
          apiUrl,
          sessionExpired: false,
          ...(maxObjectsInGet !== undefined ? { maxObjectsInGet } : {}),
          ...(maxObjectsInSet !== undefined ? { maxObjectsInSet } : {}),
        });
      },

      switchAccount: (accountId) => {
        const { accounts, activeAccountId } = get();
        if (accounts[accountId] && accountId !== activeAccountId) {
          set({ activeAccountId: accountId });
        }
      },

      logout: () => {
        set({
          accounts: {},
          primaryAccountId: null,
          activeAccountId: null,
          apiUrl: null,
          sessionExpired: false,
        });
      },

      expireSession: () => {
        get().logout();
        set({ sessionExpired: true });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: {
        getItem: (name) => {
          const value = sessionStore()?.getItem(name);
          if (!value) return null;
          try {
            return JSON.parse(value);
          } catch {
            return null;
          }
        },
        setItem: (name, value) => {
          try {
            sessionStore()?.setItem(name, JSON.stringify(value));
          } catch {
            /* storage full or unavailable: the active account is then not remembered */
          }
        },
        removeItem: (name) => {
          sessionStore()?.removeItem(name);
        },
      },
      partialize: (state) =>
        ({
          activeAccountId: state.activeAccountId,
        }) as AuthState,
    },
  ),
);

export function selectActiveAccountIsPersonal(state: AuthState): boolean {
  const { accounts, activeAccountId } = state;
  if (!activeAccountId || !Object.hasOwn(accounts, activeAccountId)) return true;
  return accounts[activeAccountId].isPersonal;
}
