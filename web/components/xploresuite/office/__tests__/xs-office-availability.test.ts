// SPDX-License-Identifier: AGPL-3.0-only
// Whether the server has the office editor (xs-office-availability.ts): the session capability first,
// else one HEAD of the host module per page, kept for the browser session and build; a network error
// or an odd status is never kept and counts as present.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const build = vi.hoisted(() => ({ id: "build-1" }));
vi.mock("@/lib/app-update", () => ({ currentBuildId: () => build.id }));

type Mod = typeof import("../xs-office-availability");

async function load(officeUrl = "/office/"): Promise<Mod> {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_XS_OFFICE_URL", officeUrl);
  return import("../xs-office-availability");
}

const answer = (status: number) => vi.fn(async () => new Response(null, { status }));
const session = (caps: Record<string, unknown>) => ({ getCapabilities: () => caps });

beforeEach(() => {
  sessionStorage.clear();
  build.id = "build-1";
});
afterEach(() => vi.unstubAllEnvs());

describe("officeAvailable", () => {
  it("present: one HEAD of the host module, then kept for the session (no second request)", async () => {
    const m = await load();
    const fetcher = answer(200);
    expect(await m.officeAvailable(null, fetcher)).toBe(true);
    expect(await m.officeAvailable(null, fetcher)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("/office/office-host.js", expect.objectContaining({ method: "HEAD" }));
    expect(m.useOfficeAvailabilityStore.getState().state).toBe("present");
  });

  it.each([404, 410])("absent on %i, kept: the next page knows at first paint and asks nothing", async (status) => {
    let m = await load();
    expect(await m.officeAvailable(null, answer(status))).toBe(false);
    expect(m.useOfficeAvailabilityStore.getState().state).toBe("absent");
    m = await load(); // a new page of the same session
    expect(m.useOfficeAvailabilityStore.getState().state).toBe("absent");
    const fetcher = answer(200);
    expect(await m.officeAvailable(null, fetcher)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("asks again under a new build", async () => {
    let m = await load();
    await m.officeAvailable(null, answer(404));
    build.id = "build-2";
    m = await load();
    expect(m.useOfficeAvailabilityStore.getState().state).toBe("unknown");
    expect(await m.officeAvailable(null, answer(200))).toBe(true);
  });

  it("a 5xx or a network error is not kept and counts as present; the next call asks again", async () => {
    const m = await load();
    expect(await m.officeAvailable(null, answer(503))).toBe(true);
    expect(m.useOfficeAvailabilityStore.getState().state).toBe("unknown");
    const failing = vi.fn(async () => { throw new TypeError("network"); });
    expect(await m.officeAvailable(null, failing as unknown as typeof fetch)).toBe(true);
    expect(m.useOfficeAvailabilityStore.getState().state).toBe("unknown");
    const fetcher = answer(404);
    expect(await m.officeAvailable(null, fetcher)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("callers at the same time share one request", async () => {
    const m = await load();
    const fetcher = answer(200);
    const [a, b] = await Promise.all([m.officeAvailable(null, fetcher), m.officeAvailable(null, fetcher)]);
    expect([a, b]).toEqual([true, true]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("the session capability: present with no request, and the editor served from its url", async () => {
    const m = await load();
    const fetcher = answer(404);
    expect(await m.officeAvailable(session({ "urn:xploresuite:office": { url: "/apps/office" } }), fetcher)).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
    expect(m.officeBaseUrl()).toBe("/apps/office/");
    const next = await load(); // kept with its url for the next page
    expect(next.useOfficeAvailabilityStore.getState()).toMatchObject({ state: "present", url: "/apps/office/" });
  });

  it("the capability without a url keeps the build's place", async () => {
    const m = await load();
    expect(await m.officeAvailable(session({ "urn:xploresuite:office": {} }), answer(404))).toBe(true);
    expect(m.officeBaseUrl()).toBe("/office/");
  });

  it("a session without the capability falls back to the HEAD", async () => {
    const m = await load();
    const fetcher = answer(404);
    expect(await m.officeAvailable(session({ "urn:ietf:params:jmap:core": {} }), fetcher)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("a build without the editor's place: absent, nothing asked", async () => {
    const m = await load("");
    const fetcher = answer(200);
    expect(m.useOfficeAvailabilityStore.getState().state).toBe("absent");
    expect(await m.officeAvailable(null, fetcher)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
