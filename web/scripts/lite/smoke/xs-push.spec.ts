// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { xsPushOrigin } from "./playwright.xs-push.config";

// The service-worker half of direct Web Push in a real browser: what Stalwart's encrypted
// pushes turn into once the push service has decrypted them. The page half (subscribe,
// PushSubscription/set, verification) is covered by lib/xploresuite/__tests__/direct-push.test.ts.

const SCOPE = `${xsPushOrigin}/webmail/`;
const ACCOUNT = { label: "alice@example.org", showPreviews: true, notify: true, sound: true, honorAppLock: false, strings: {} };

async function setUp(page: Page): Promise<{ cdp: CDPSession; registrationId: string }> {
  await page.context().grantPermissions(["notifications"], { origin: xsPushOrigin });
  // A blank page inside the scope (the app itself would try to sign in).
  await page.route("**/webmail/__xs-push-test", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>xs push</title>" }));
  await page.goto("/webmail/__xs-push-test");
  const cdp = await page.context().newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const hit = registrations.find((r: { scopeURL: string; isDeleted: boolean }) => r.scopeURL === SCOPE && !r.isDeleted);
      if (hit) resolve(hit.registrationId);
    });
  });
  await cdp.send("ServiceWorker.enable");
  await page.evaluate(async () => {
    (window as unknown as { xsMessages: unknown[] }).xsMessages = [];
    navigator.serviceWorker.addEventListener("message", (event) => (window as unknown as { xsMessages: unknown[] }).xsMessages.push(event.data));
    navigator.serviceWorker.startMessages();
    await navigator.serviceWorker.register("/webmail/xs-sw.js?v=smoke", { scope: "/webmail/", updateViaCache: "none" });
    await navigator.serviceWorker.ready;
  });
  return { cdp, registrationId: await registered };
}

async function push(cdp: CDPSession, registrationId: string, payload: unknown) {
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: xsPushOrigin, registrationId, data: JSON.stringify(payload) });
}

async function putState(page: Page, path: string, value: unknown) {
  await page.evaluate(async ({ path, value }) => {
    const cache = await caches.open("xs-direct-push-v1");
    await cache.put(`${location.origin}/__xs-push/${path}`, new Response(JSON.stringify(value)));
  }, { path, value });
}

function shown(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration("/webmail/");
    const list = await registration!.getNotifications();
    return list.map((n) => ({ title: n.title, body: n.body, tag: n.tag, data: n.data }));
  });
}

test("PushVerification reaches the open page and the worker's store", async ({ page }) => {
  const { cdp, registrationId } = await setUp(page);
  await push(cdp, registrationId, { "@type": "PushVerification", pushSubscriptionId: "ps-1", verificationCode: "abc123" });
  await expect.poll(() => page.evaluate(() => (window as unknown as { xsMessages: unknown[] }).xsMessages))
    .toContainEqual({ type: "xs-push-verification", pushSubscriptionId: "ps-1", verificationCode: "abc123" });
  const stored = await page.evaluate(async () => {
    const hit = await (await caches.open("xs-direct-push-v1")).match(`${location.origin}/__xs-push/verification/ps-1`);
    return hit ? hit.json() : null;
  });
  expect(stored.code).toBe("abc123");
  // The silent notification that ends the push is gone again.
  expect(await shown(page)).toEqual([]);
});

test("EmailPush shows sender and subject, once; StateChange after it adds nothing", async ({ page }) => {
  const { cdp, registrationId } = await setUp(page);
  await putState(page, "account/acc-1", ACCOUNT);
  const email = { id: "e1", threadId: "t1", from: [{ name: "Bob Builder", email: "bob@example.org" }], subject: "Quarterly numbers" };
  await push(cdp, registrationId, { "@type": "EmailPush", accountId: "acc-1", emails: [email] });
  await expect.poll(() => shown(page)).toEqual([
    expect.objectContaining({ title: "Bob Builder", body: "Quarterly numbers", tag: "xploresuite-mail:acc-1" }),
  ]);
  await push(cdp, registrationId, { "@type": "EmailPush", accountId: "acc-1", emails: [email] });
  await push(cdp, registrationId, { "@type": "StateChange", changed: { "acc-1": { EmailDelivery: "s9" } } });
  await page.waitForTimeout(500);
  expect((await shown(page)).map((n) => n.title)).toEqual(["Bob Builder"]);
});

test("with previews off only 'New message' and the account are shown", async ({ page }) => {
  const { cdp, registrationId } = await setUp(page);
  await putState(page, "account/acc-2", { ...ACCOUNT, showPreviews: false });
  await push(cdp, registrationId, { "@type": "EmailPush", accountId: "acc-2", emails: [{ id: "e9", threadId: "t9" }] });
  await expect.poll(() => shown(page)).toEqual([
    expect.objectContaining({ title: "New message", body: "alice@example.org", tag: "xploresuite-mail:acc-2" }),
  ]);
});

test("StateChange with no EmailPush gives a generic 'New mail'", async ({ page }) => {
  const { cdp, registrationId } = await setUp(page);
  await putState(page, "account/acc-3", ACCOUNT);
  await push(cdp, registrationId, { "@type": "StateChange", changed: { "acc-3": { EmailDelivery: "s1" } } });
  await expect.poll(() => shown(page)).toEqual([
    expect.objectContaining({ title: "New mail", body: "alice@example.org", tag: "xploresuite-mail:acc-3" }),
  ]);
});
