// SPDX-License-Identifier: AGPL-3.0-only
// For the screenshot scripts that sign in to dev instance A and pick light or dark: put the
// account's light/dark preference back to "system" before the browser context closes.
//
// Why: the preference follows the user. A page that sets 'xs-theme' (an init script, the bar's
// toggle) makes a pick that the web app stamps and syncs to the account's private metadata
// (web/lib/xploresuite/color-mode.ts, web/stores/xs-theme-store.ts); every later browser of that
// user, the product owner's included, would open in that mode.
//
//   const { restoreSystemMode } = require('./account-mode.cjs');
//   await restoreSystemMode(page, 'http://localhost:8080');   // throws when it could not
'use strict';

/** The request that carries the settings to the account: a Mailbox/set of the Inbox's metadata. */
function isSettingsWrite(response) {
  let pathname = '';
  try { pathname = new URL(response.url()).pathname; } catch { return false; }
  const body = response.request().postData() || '';
  return /\/jmap\/?$/.test(pathname) && body.includes('"Mailbox/set"') && body.includes('settings.shard') && response.ok();
}

async function pickSystem(page) {
  return page.evaluate(() => {
    const shell = window.XploreSuiteShell;
    if (!shell || typeof shell.setThemePreference !== 'function') return false;
    shell.setThemePreference('system');
    return true;
  }).catch(() => false);
}

/**
 * Picks "system" the way a user does (the shared bar) and waits until the web app has sent it to
 * the server. `base`: the instance's origin, for when the page shows no part of the web app.
 */
async function restoreSystemMode(page, base, timeout = 20000) {
  if (page.isClosed()) throw new Error('the page is closed: cannot put the mode back');
  for (const where of ['here', 'webmail']) {
    if (where === 'webmail') await page.goto(`${base}/webmail/`, { waitUntil: 'load' });
    const sent = page.waitForResponse(isSettingsWrite, { timeout });
    // A page that changes 'xs-theme' on every load (an init script) must not undo it before it is sent.
    if (!(await pickSystem(page))) {
      sent.catch(() => {});
      continue;
    }
    try {
      await sent;
      return;
    } catch {
      // no web app on this page (the office editor alone): from the mail app, which syncs on load
    }
  }
  throw new Error(`the account's light/dark mode could not be put back to "system" (from ${page.url()})`);
}

module.exports = { restoreSystemMode };
