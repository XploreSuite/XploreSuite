// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { gateView } from '@admin/components/layout/ProtectedRoute';

const base = {
  checked: true,
  isLoading: false,
  isAuthenticated: true,
  hasToken: true,
  sessionExpired: false,
  awaitingServer: false,
  serverUnreachable: false,
};

describe('the console sign-in gate', () => {
  it('waits for the session check', () => {
    expect(gateView({ ...base, checked: false })).toBe('checking');
    expect(gateView({ ...base, isLoading: true })).toBe('checking');
  });
  it('sends signed-out visitors to the sign-in', () => {
    expect(gateView({ ...base, isAuthenticated: false, hasToken: false })).toBe('redirecting');
  });
  it('asks to sign in again when the session could not be renewed', () => {
    expect(gateView({ ...base, sessionExpired: true })).toBe('expired');
  });
  it('explains a sign-in without a bearer token', () => {
    expect(gateView({ ...base, hasToken: false })).toBe('no-token');
  });
  it('waits, not "cannot open", while an OAuth login is still on its device-only client', () => {
    expect(gateView({ ...base, hasToken: false, awaitingServer: true })).toBe('checking');
  });
  it('says the server cannot be reached when the app started without it', () => {
    expect(gateView({ ...base, hasToken: false, awaitingServer: true, serverUnreachable: true })).toBe('offline');
  });
  it('a sign-in without a token is only "cannot open" once nothing more is coming', () => {
    // A password login started offline: it will never have a bearer token.
    expect(gateView({ ...base, hasToken: false, serverUnreachable: true })).toBe('no-token');
  });
  it('a session that expired says so even while on the local copy', () => {
    expect(gateView({ ...base, hasToken: false, awaitingServer: true, sessionExpired: true })).toBe('expired');
  });
  it('goes from the local copy to the console without ever showing "cannot open"', () => {
    const sequence = [
      { ...base, checked: false, isAuthenticated: false, hasToken: false },
      // checkAuth is done: the local copy is on screen, the real connect runs.
      { ...base, hasToken: false, awaitingServer: true },
      // The real client swapped in with its token.
      base,
    ].map(gateView);
    expect(sequence).toEqual(['checking', 'checking', 'ready']);
    expect(sequence).not.toContain('no-token');
  });
  it('lets a usable session through', () => {
    expect(gateView(base)).toBe('ready');
  });
});
