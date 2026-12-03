// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { gateView } from '@admin/components/layout/ProtectedRoute';

const base = { checked: true, isLoading: false, isAuthenticated: true, hasToken: true, sessionExpired: false };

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
  it('lets a usable session through', () => {
    expect(gateView(base)).toBe('ready');
  });
});
