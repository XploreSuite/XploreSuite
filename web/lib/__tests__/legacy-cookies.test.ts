import { afterEach, describe, expect, it } from 'vitest';
import { LEGACY_PREFIX } from '@/lib/legacy-names';
import {
  applySignedOutStart,
  LEGACY_LOCAL_COOKIE,
  LOCAL_COOKIE,
  signedOutStartScript,
  signedOutStartTarget,
  START_COOKIE,
  type StartRequest,
} from '@/lib/signed-out-start';
import {
  APP_FRAME_ORIGINS_COOKIE,
  LEGACY_APP_FRAME_ORIGINS_COOKIE,
  LEGACY_APP_FRAME_ORIGINS_SECURE_COOKIE,
  pickAppFrameOriginsCookie,
  serializeAppFrameOrigins,
} from '@/lib/security/app-frame-origins';
import { readAppFrameOrigins } from '@/lib/security/app-frame-origins-client';

function clearCookies(): void {
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; path=/; max-age=0`;
  }
}

afterEach(() => {
  clearCookies();
  localStorage.clear();
});

const request = (cookieNames: string[]): StartRequest => ({
  method: 'GET',
  pathname: '/',
  search: '',
  header: (name) => (name === 'sec-fetch-dest' ? 'document' : null),
  cookieNames,
  locales: ['en'],
  intlRedirect: null,
  demoMode: false,
});

describe('renamed cookies', () => {
  it('the old names are the old prefix with the same suffix', () => {
    expect(LEGACY_LOCAL_COOKIE).toBe(`${LEGACY_PREFIX}_local`);
    expect(LOCAL_COOKIE).toBe('xploresuite_local');
    expect(LEGACY_APP_FRAME_ORIGINS_SECURE_COOKIE).toBe(`__Host-${LEGACY_PREFIX}_app_frame_origins`);
  });

  it('a browser that only has the old marker is not sent to the sign-in page', () => {
    expect(signedOutStartTarget(request([]))).toBe('/login');
    expect(signedOutStartTarget(request([LOCAL_COOKIE]))).toBeNull();
    expect(signedOutStartTarget(request([LEGACY_LOCAL_COOKIE]))).toBeNull();
  });

  it('the page script writes the marker under the new name and expires the old one', () => {
    document.cookie = `${LEGACY_LOCAL_COOKIE}=1; path=/`;
    localStorage.setItem('auth-storage', JSON.stringify({ state: { isAuthenticated: true } }));
    const cfg = JSON.parse(/\(window,document,(\{.*\})\);\}catch/.exec(signedOutStartScript(''))![1]);
    applySignedOutStart(window, document, cfg);
    expect(document.cookie).toContain(`${LOCAL_COOKIE}=1`);
    expect(document.cookie).not.toContain(`${LEGACY_LOCAL_COOKIE}=`);
    expect(document.cookie).not.toContain(START_COOKIE);
  });

  it('the inline start script carries no old name (a camelCase code identifier aside)', () => {
    expect(signedOutStartScript('/webmail')).not.toMatch(new RegExp(`${LEGACY_PREFIX}[-_:.]`, 'i'));
  });

  it('the proxy reads the frame-origins cookie under the old names when the new one is missing', () => {
    const jar: Record<string, string> = { [LEGACY_APP_FRAME_ORIGINS_SECURE_COOKIE]: 'old-secure' };
    expect(pickAppFrameOriginsCookie((n) => jar[n], true)).toBe('old-secure');
    jar[`__Host-xploresuite_app_frame_origins`] = 'new-secure';
    expect(pickAppFrameOriginsCookie((n) => jar[n], true)).toBe('new-secure');
    const plain: Record<string, string> = { [LEGACY_APP_FRAME_ORIGINS_COOKIE]: 'old-plain' };
    expect(pickAppFrameOriginsCookie((n) => plain[n], false)).toBe('old-plain');
    expect(pickAppFrameOriginsCookie((n) => plain[n], true)).toBeUndefined();
  });

  it('the client moves the frame-origins cookie to the new name', () => {
    const value = serializeAppFrameOrigins(['https://apps.example.org']);
    document.cookie = `${LEGACY_APP_FRAME_ORIGINS_COOKIE}=${value}; path=/`;
    expect(readAppFrameOrigins()).toEqual(['https://apps.example.org']);
    expect(document.cookie).toContain(`${APP_FRAME_ORIGINS_COOKIE}=${value}`);
    expect(document.cookie).not.toContain(`${LEGACY_APP_FRAME_ORIGINS_COOKIE}=`);
    // Read again: from the new one.
    expect(readAppFrameOrigins()).toEqual(['https://apps.example.org']);
  });
});
