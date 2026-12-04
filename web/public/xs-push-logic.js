// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only
/* eslint-disable no-undef */

// XploreSuite direct Web Push: what a push from the mail server says, as pure functions
// (no Cache API, no clients, no showNotification). public/xs-sw.js loads this with
// importScripts and does the I/O; lib/xploresuite/__tests__ load it in a VM.
//
// Payloads (RFC 8620 7.2 and draft-ietf-jmap-emailpush, as the mail server sends them, decrypted by
// the browser):
//   {"@type":"PushVerification","pushSubscriptionId":"..","verificationCode":".."}
//   {"@type":"EmailPush","accountId":"..","emails":[{"id":"..","threadId":"..","from":[..],"subject":".."}],"state":".."}
//   {"@type":"StateChange","changed":{"<accountId>":{"EmailDelivery":"..",...}}}
//   {"@type":"CalendarAlert",...}
// A relay's push (upstream public/sw.js) carries no "@type" and is left to sw.js.

(function (scope) {
  "use strict";

  var DIRECT_TYPES = ["PushVerification", "EmailPush", "StateChange", "CalendarAlert"];

  var DEFAULT_STRINGS = {
    newMessage: "New message",
    newMessages: "{count} new messages",
    newMail: "New mail",
    noSubject: "(no subject)",
    moreOne: "+1 more message",
    moreMany: "+{count} more messages",
    calendarReminder: "Calendar reminder",
    pushOn: "Notifications are on",
  };

  // As many message ids as one notification stands for (upstream NOTIFICATION_IDS_LIMIT).
  var IDS_ON_SCREEN_LIMIT = 100;

  /** The worker's directory without a trailing slash: the mount prefix ("" or "/webmail"). */
  function basePathOf(href) {
    var path = new URL(href).pathname;
    return path.replace(/[^/]*$/, "").replace(/\/+$/, "");
  }

  /** A push message's JSON, or null (no data, not JSON, not an object). */
  function parsePayload(data) {
    if (!data) return null;
    var value = null;
    try {
      if (typeof data.json === "function") value = data.json();
      else if (typeof data === "string") value = JSON.parse(data);
      else value = data;
    } catch (_) {
      return null;
    }
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  }

  /** A push straight from the mail server (a JMAP "@type"), not a relay's. */
  function isDirectPayload(payload) {
    return !!payload && typeof payload["@type"] === "string" && DIRECT_TYPES.indexOf(payload["@type"]) !== -1;
  }

  function strings(account) {
    var out = {};
    var own = account && account.strings && typeof account.strings === "object" ? account.strings : {};
    for (var key in DEFAULT_STRINGS) {
      out[key] = typeof own[key] === "string" && own[key] ? own[key] : DEFAULT_STRINGS[key];
    }
    return out;
  }

  function fill(text, values) {
    return String(text).replace(/\{(\w+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : all;
    });
  }

  /** The verification in a PushVerification, or null. */
  function verificationOf(payload) {
    if (!payload || payload["@type"] !== "PushVerification") return null;
    var id = payload.pushSubscriptionId;
    var code = payload.verificationCode;
    if (typeof id !== "string" || !id || typeof code !== "string" || !code) return null;
    return { pushSubscriptionId: id, verificationCode: code };
  }

  /** An EmailPush's account and messages (only entries with an id), or null. */
  function emailPushOf(payload) {
    if (!payload || payload["@type"] !== "EmailPush") return null;
    var accountId = typeof payload.accountId === "string" ? payload.accountId : "";
    var emails = Array.isArray(payload.emails)
      ? payload.emails.filter(function (e) { return e && typeof e === "object" && typeof e.id === "string" && e.id; })
      : [];
    return { accountId: accountId, emails: emails };
  }

  /** The accounts a StateChange names, and those of them with new deliveries. */
  function stateChangeOf(payload) {
    if (!payload || payload["@type"] !== "StateChange" || !payload.changed || typeof payload.changed !== "object") {
      return { accounts: [], delivered: [] };
    }
    var accounts = Object.keys(payload.changed);
    var delivered = accounts.filter(function (id) {
      var types = payload.changed[id];
      return types && typeof types === "object" && Object.prototype.hasOwnProperty.call(types, "EmailDelivery");
    });
    return { accounts: accounts, delivered: delivered };
  }

  /** The message to headline: the latest received, else the last one listed. */
  function newestOf(emails) {
    var best = emails[emails.length - 1] || null;
    var bestAt = -Infinity;
    for (var i = 0; i < emails.length; i++) {
      var at = typeof emails[i].receivedAt === "string" ? Date.parse(emails[i].receivedAt) : NaN;
      if (!isNaN(at) && at >= bestAt) {
        bestAt = at;
        best = emails[i];
      }
    }
    return best;
  }

  function senderOf(email) {
    var from = email && Array.isArray(email.from) ? email.from[0] : null;
    if (!from || typeof from !== "object") return "";
    var name = typeof from.name === "string" ? from.name.trim() : "";
    var address = typeof from.email === "string" ? from.email.trim() : "";
    return name || address;
  }

  function mailTag(accountId) {
    // The tag upstream uses for an account's mail: one notification per account, replaced by
    // the next, and closed by the app lock and at sign-out like upstream's.
    return "xploresuite-mail:" + (accountId || "default");
  }

  /**
   * The notification for an EmailPush.
   *   accountId, fresh: the messages not announced before (at least one);
   *   onScreen: ids the account's notification already stands for;
   *   account: what the page left for this login (null: nothing known, so nothing from the
   *   message is shown); hidden: the app lock hides content now;
   *   audible: sound on and not in a quiet window.
   */
  function emailNotification(input) {
    var account = input.account || null;
    var text = strings(account);
    var fresh = input.fresh || [];
    var onScreen = Array.isArray(input.onScreen) ? input.onScreen : [];
    var label = account && typeof account.label === "string" ? account.label : "";
    var previews = !!(account && account.showPreviews === true) && !input.hidden;
    var seen = {};
    var ids = [];
    onScreen.concat(fresh.map(function (e) { return e.id; })).forEach(function (id) {
      if (typeof id === "string" && !seen[id]) {
        seen[id] = true;
        ids.push(id);
      }
    });
    ids = ids.slice(-IDS_ON_SCREEN_LIMIT);
    var newest = newestOf(fresh);
    var more = Math.max(ids.length - 1, 0);
    var title;
    var body;
    if (previews && newest) {
      title = senderOf(newest) || text.newMail;
      body = (typeof newest.subject === "string" && newest.subject.trim()) ? newest.subject : text.noSubject;
      if (more > 0) body += "\n" + (more === 1 ? text.moreOne : fill(text.moreMany, { count: more }));
    } else {
      title = more > 0 ? fill(text.newMessages, { count: ids.length }) : text.newMessage;
      body = label;
    }
    var data = more === 0 && newest
      ? { xs: 1, kind: "email", accountId: input.accountId, emailId: newest.id, threadId: typeof newest.threadId === "string" ? newest.threadId : undefined, ids: ids }
      : { xs: 1, kind: "mail-list", accountId: input.accountId, ids: ids };
    return {
      title: title,
      options: {
        body: body,
        tag: mailTag(input.accountId),
        data: data,
        renotify: !!input.audible,
        silent: !input.audible,
      },
    };
  }

  /** The generic notification for new mail without message details (a StateChange). */
  function newMailNotification(input) {
    var account = input.account || null;
    var text = strings(account);
    return {
      title: text.newMail,
      options: {
        body: account && typeof account.label === "string" ? account.label : "",
        tag: mailTag(input.accountId),
        data: { xs: 1, kind: "mail-list", accountId: input.accountId, ids: [] },
        renotify: !!input.audible,
        silent: !input.audible,
      },
    };
  }

  function calendarNotification(payload, account) {
    var text = strings(account);
    var id = payload && typeof payload.calendarEventId === "string" ? payload.calendarEventId : "";
    return {
      title: text.calendarReminder,
      options: {
        body: account && typeof account.label === "string" ? account.label : "",
        tag: "xs-calendar:" + (id || "default"),
        data: { xs: 1, kind: "calendar", accountId: payload && typeof payload.accountId === "string" ? payload.accountId : "" },
      },
    };
  }

  /**
   * Where a click goes: the message (upstream's permalink, /mail/message/<id>?owner=<account>),
   * the account's Inbox, or the calendar. Always a path under the worker's own prefix.
   */
  function clickUrl(data, basePath) {
    var base = basePath || "";
    if (!data || data.xs !== 1) return base + "/";
    var owner = typeof data.accountId === "string" && data.accountId ? "?owner=" + encodeURIComponent(data.accountId) : "";
    if (data.kind === "email" && typeof data.emailId === "string" && data.emailId) {
      return base + "/mail/message/" + encodeURIComponent(data.emailId) + owner;
    }
    if (data.kind === "mail-list") return base + "/mail/folder/inbox" + owner;
    if (data.kind === "calendar") return base + "/calendar";
    return base + "/";
  }

  scope.XsPushLogic = {
    basePathOf: basePathOf,
    parsePayload: parsePayload,
    isDirectPayload: isDirectPayload,
    strings: strings,
    verificationOf: verificationOf,
    emailPushOf: emailPushOf,
    stateChangeOf: stateChangeOf,
    emailNotification: emailNotification,
    newMailNotification: newMailNotification,
    calendarNotification: calendarNotification,
    clickUrl: clickUrl,
    mailTag: mailTag,
  };
})(self);
