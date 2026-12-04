// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only
/* eslint-disable no-undef */

// XploreSuite service worker: direct Web Push from the mail server, then everything else of
// The app's own worker (public/sw.js, loaded below: offline shell, share target, relay pushes,
// notification actions, ...). lib/app-update.ts registers this file instead of sw.js when the
// build carries direct push (lib/xploresuite/direct-push-flag.ts).
//
// Its listeners are added before sw.js's, so they run first. A push with a JMAP "@type" comes
// from the mail server itself (lib/xploresuite/direct-push.ts) and is handled here alone
// (stopImmediatePropagation); a relay's push has none and goes on to sw.js untouched. The same
// for clicks on the notifications shown here (data.xs === 1).
//
// What the page leaves for the worker, in Cache Storage "xs-direct-push-v1" under
// <origin>/__xs-push/: account/<accountId> (label, previews on or off, notify, sound, words);
// what the worker leaves for the page: verification/<pushSubscriptionId> (the code, for a page
// that wasn't listening), notified/<accountId> (ids already announced) and
// last-email-push/<accountId>.
//
// Imports carry this worker's ?v=<build> so a new build never runs with an old build's files.

importScripts("xs-push-logic.js" + self.location.search);

(function () {
  "use strict";

  var L = self.XsPushLogic;
  var BASE = L.basePathOf(self.location.href);
  var CACHE = "xs-direct-push-v1";
  var ICON = BASE + "/icon-192x192.png";
  var BADGE = BASE + "/notification-badge-96x96.png";
  var NOTIFIED_LIMIT = 200;
  // A StateChange for an account that had an EmailPush this recently announces nothing new.
  var EMAIL_PUSH_COVERS_MS = 120000;

  function key(path) {
    return self.location.origin + "/__xs-push/" + path;
  }

  async function readJson(path) {
    try {
      var cache = await caches.open(CACHE);
      var hit = await cache.match(key(path));
      return hit ? await hit.json() : null;
    } catch (_) {
      return null;
    }
  }

  async function writeJson(path, value) {
    try {
      var cache = await caches.open(CACHE);
      await cache.put(key(path), new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } }));
    } catch (_) {
      // Best effort: delivering the notification is what matters.
    }
  }

  function readAccount(accountId) {
    return accountId ? readJson("account/" + encodeURIComponent(accountId)) : Promise.resolve(null);
  }

  /** Any login's words: a PushVerification names no account. */
  async function anyAccount() {
    try {
      var cache = await caches.open(CACHE);
      var keys = await cache.keys();
      for (var i = 0; i < keys.length; i++) {
        var url = typeof keys[i] === "string" ? keys[i] : keys[i].url;
        if (url.indexOf(key("account/")) === 0) {
          var hit = await cache.match(url);
          if (hit) return await hit.json();
        }
      }
    } catch (_) {
      // English, then.
    }
    return null;
  }

  async function readNotified(accountId) {
    var stored = await readJson("notified/" + encodeURIComponent(accountId || "default"));
    return stored && Array.isArray(stored.ids) ? stored.ids.filter(function (id) { return typeof id === "string"; }) : [];
  }

  function writeNotified(accountId, ids) {
    var unique = Array.from(new Set(ids)).slice(-NOTIFIED_LIMIT);
    return writeJson("notified/" + encodeURIComponent(accountId || "default"), { ids: unique });
  }

  async function idsOnScreen(tag) {
    try {
      var shown = (await self.registration.getNotifications({ tag: tag }))[0];
      var data = shown && shown.data;
      if (!data || data.xs !== 1) return [];
      return Array.isArray(data.ids) ? data.ids.filter(function (id) { return typeof id === "string"; }) : [];
    } catch (_) {
      return [];
    }
  }

  function show(notification) {
    var options = Object.assign({ icon: ICON, badge: BADGE }, notification.options);
    return self.registration.showNotification(notification.title, options);
  }

  /**
   * Every push has to end in a notification: Safari drops the subscription after three
   * without one, Chrome and Firefox spend a quota or show a notice of their own (upstream
   * showWithoutAlert, #1322). With nothing to say, one comes and goes at once, silently.
   */
  async function showNothing(tag, title) {
    var ownTag = tag + ":nothing-new";
    try {
      await self.registration.showNotification(title, { icon: ICON, badge: BADGE, tag: ownTag, silent: true, renotify: false, data: { xs: 1, kind: "none" } });
      var shown = await self.registration.getNotifications({ tag: ownTag });
      for (var i = 0; i < shown.length; i++) shown[i].close();
    } catch (_) {
      // Nothing more a worker can do.
    }
  }

  async function contentHidden(account) {
    // Upstream's app lock (sw.js appLockHidesContent): only where the page runs one.
    if (!account || account.honorAppLock !== true || typeof appLockHidesContent !== "function") return false;
    try {
      return await appLockHidesContent();
    } catch (_) {
      return true;
    }
  }

  async function audibleFor(account, accountId) {
    if (account && account.sound === false) return false;
    // Upstream's: one alert of a burst across accounts rings (sw.js withinQuietWindow).
    if (typeof withinQuietWindow === "function") {
      try {
        return !(await withinQuietWindow(accountId));
      } catch (_) {
        return true;
      }
    }
    return true;
  }

  async function windowClients() {
    try {
      return await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    } catch (_) {
      return [];
    }
  }

  async function handleVerification(verification) {
    // Kept first: the page may not be listening yet (its create() is still on the way), or it
    // was closed and picks the code up when it next runs (lib/xploresuite/direct-push.ts).
    await writeJson("verification/" + encodeURIComponent(verification.pushSubscriptionId), {
      code: verification.verificationCode,
      at: Date.now(),
    });
    var open = await windowClients();
    for (var i = 0; i < open.length; i++) {
      try {
        open[i].postMessage({ type: "xs-push-verification", pushSubscriptionId: verification.pushSubscriptionId, verificationCode: verification.verificationCode });
      } catch (_) {
        // A closed client.
      }
    }
    var account = await anyAccount();
    await showNothing("xs-push:verify", L.strings(account).pushOn);
  }

  async function handleEmailPush(push) {
    var accountId = push.accountId;
    var tag = L.mailTag(accountId);
    await writeJson("last-email-push/" + encodeURIComponent(accountId || "default"), { at: Date.now() });
    var account = await readAccount(accountId);
    var notified = await readNotified(accountId);
    var fresh = push.emails.filter(function (email) { return notified.indexOf(email.id) === -1; });
    if (fresh.length === 0) {
      await showNothing(tag, L.strings(account).newMail);
      return;
    }
    var freshIds = fresh.map(function (email) { return email.id; });
    // "Email notifications" off or do not disturb on for this login.
    if (account && account.notify === false) {
      await writeNotified(accountId, notified.concat(freshIds));
      await showNothing(tag, L.strings(account).newMail);
      return;
    }
    var notification = L.emailNotification({
      accountId: accountId,
      fresh: fresh,
      onScreen: await idsOnScreen(tag),
      account: account,
      hidden: await contentHidden(account),
      audible: await audibleFor(account, accountId),
    });
    await show(notification);
    await writeNotified(accountId, notified.concat(freshIds));
  }

  async function handleStateChange(change, payload, event) {
    var accounts = [];
    for (var i = 0; i < change.accounts.length; i++) {
      var account = await readAccount(change.accounts[i]);
      if (account) accounts.push({ id: change.accounts[i], account: account });
    }
    if (accounts.length === 0) {
      // Not about a login with direct push: a relay's push in the JMAP shape. Upstream's.
      if (typeof handlePush === "function") return handlePush(event);
      await showNothing("xploresuite-mail:default", "New mail");
      return;
    }
    var shown = false;
    for (var j = 0; j < accounts.length; j++) {
      var id = accounts[j].id;
      var entry = accounts[j].account;
      if (change.delivered.indexOf(id) === -1 || entry.notify === false) continue;
      // New mail normally comes as EmailPush (the subscription's delivery filter); a plain
      // EmailDelivery state change then says nothing more.
      var last = await readJson("last-email-push/" + encodeURIComponent(id));
      if (last && typeof last.at === "number" && Date.now() - last.at < EMAIL_PUSH_COVERS_MS) continue;
      await show(L.newMailNotification({ accountId: id, account: entry, audible: await audibleFor(entry, id) }));
      shown = true;
    }
    if (!shown) await showNothing(L.mailTag(accounts[0].id), L.strings(accounts[0].account).newMail);
  }

  async function handleDirectPush(payload, event) {
    try {
      var verification = L.verificationOf(payload);
      if (verification) return await handleVerification(verification);
      var emailPush = L.emailPushOf(payload);
      if (emailPush) return await handleEmailPush(emailPush);
      if (payload["@type"] === "StateChange") return await handleStateChange(L.stateChangeOf(payload), payload, event);
      if (payload["@type"] === "CalendarAlert") {
        var account = await readAccount(typeof payload.accountId === "string" ? payload.accountId : "");
        return await show(L.calendarNotification(payload, account));
      }
      await showNothing("xs-push:other", "New mail");
    } catch (_) {
      // Nothing above may cost the user the alert, or the browser its quota for this site.
      await showNothing("xs-push:error", "New mail");
    }
  }

  /** Windows a click may take over, the one in front first (upstream windowsForClick). */
  function windowsForClick(all) {
    var score = function (client) { return client.focused ? 0 : client.visibilityState === "visible" ? 1 : 2; };
    return all
      .filter(function (client) {
        if (client.frameType && client.frameType !== "top-level") return false;
        try {
          return !/\/(popout|protocol)(\/|$)/.test(new URL(client.url).pathname);
        } catch (_) {
          return true;
        }
      })
      .sort(function (a, b) { return score(a) - score(b); });
  }

  async function handleClick(data) {
    if (data.kind === "none") return;
    var target = L.clickUrl(data, BASE);
    var all = await windowClients();
    var candidates = windowsForClick(all);
    for (var i = 0; i < candidates.length; i++) {
      var client = candidates[i];
      if (!("focus" in client)) continue;
      try {
        // Focus first, navigate second: navigate() spends the click's user activation (see
        // upstream handleNotificationClick).
        var focused = await client.focus();
        if (focused && "navigate" in focused) {
          try {
            await focused.navigate(target);
          } catch (_) {
            // Focused but not navigated still beats nothing.
          }
        }
        return;
      } catch (_) {
        // Try the next window, then a new one.
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  }

  self.addEventListener("push", function (event) {
    var payload = L.parsePayload(event.data);
    if (!L.isDirectPayload(payload)) return;
    event.stopImmediatePropagation();
    event.waitUntil(handleDirectPush(payload, event));
  });

  self.addEventListener("notificationclick", function (event) {
    var data = event.notification && event.notification.data;
    if (!data || data.xs !== 1) return;
    event.stopImmediatePropagation();
    event.notification.close();
    event.waitUntil(handleClick(data));
  });

  // For tests (lib/xploresuite/__tests__/xs-sw.test.ts).
  self.__xsPush = { handleDirectPush: handleDirectPush, handleClick: handleClick };
})();

importScripts("sw.js" + self.location.search);
