/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { useAuthStore } from '@admin/stores/authStore';
import { ApiError, NetworkError, isAbortError } from '@admin/services/errors';
import { getWebAccessToken, isWebTokenExpiringSoon, refreshWebAccessToken } from '@/lib/admin-bridge/web-session';

export { ApiError } from '@admin/services/errors';

export function getApiBaseUrl(): string {
  // XploreSuite: Next.js build-time env (was VITE_API_BASE_URL)
  const envUrl = process.env.NEXT_PUBLIC_ADMIN_API_BASE_URL;
  if (envUrl && envUrl.length > 0) {
    return envUrl.replace(/\/+$/, '');
  }
  return window.location.origin;
}

function expireSession(): ApiError {
  useAuthStore.getState().expireSession();
  return new ApiError(401, 'Unauthorized', null);
}

// XploreSuite: the console spends no refresh token of its own. Renewal is the
// web app's (stores/auth-store.ts refreshAccessToken, one renewal at a time),
// reached through lib/admin-bridge/web-session.ts; a session it cannot renew
// marks the console's session expired (sign in again).
export async function refreshAccessToken(): Promise<void> {
  const token = await refreshWebAccessToken();
  if (!token) throw expireSession();
}

export async function readErrorBody(response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch (err) {
    return { detail: `Failed to read error response: ${String(err)}` };
  }
  if (text.length === 0) return null;
  if (response.headers.get('Content-Type')?.toLowerCase().includes('html')) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function send(
  path: string,
  options: RequestInit | undefined,
): Promise<{ response: Response; token: string | null }> {
  const accessToken = getWebAccessToken();
  const headers = new Headers(options?.headers);
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  try {
    const response = await fetch(`${getApiBaseUrl()}${path}`, { ...options, headers, redirect: 'follow' });
    return { response, token: accessToken };
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new NetworkError(err);
  }
}

export async function apiFetch(path: string, options?: RequestInit): Promise<Response> {
  if (isWebTokenExpiringSoon()) {
    // Renew ahead of time; a failed renewal is fine while the token still works.
    await refreshWebAccessToken();
  }

  const first = await send(path, options);
  let response = first.response;

  if (response.status === 401) {
    if (!getWebAccessToken()) {
      throw expireSession();
    }
    // Someone else renewed meanwhile: just try again with the new token.
    if (getWebAccessToken() === first.token) {
      const renewed = await refreshWebAccessToken();
      if (!renewed) throw expireSession();
    }
    response = (await send(path, options)).response;
    if (response.status === 401) {
      throw expireSession();
    }
  }

  if (!response.ok) {
    throw new ApiError(response.status, response.statusText, await readErrorBody(response));
  }

  return response;
}

export async function apiFetchJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await apiFetch(path, options);
  return (await response.json()) as T;
}
