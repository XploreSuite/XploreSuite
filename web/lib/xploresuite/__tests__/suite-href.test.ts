import { describe, expect, it } from "vitest";
import { crossMountHref } from "../suite-href";

describe("crossMountHref: the bar's links from each mount", () => {
  it.each([
    // under a section mount: a full load into the home mount, locale kept, query kept
    ["/admin", "/settings", "/webmail/en/settings"],
    ["/admin", "/", "/webmail/en/"],
    ["/admin", "/calendar", "/webmail/en/calendar"],
    ["/admin", "/files?office=docs", "/webmail/en/files?office=docs"],
    ["/account", "/settings", "/webmail/en/settings"],
  ])("from %s, %s -> %s", (mount, route, href) => {
    expect(crossMountHref(route, "en", mount, "/webmail")).toBe(href);
  });

  it("keeps the page's locale", () => {
    expect(crossMountHref("/settings", "de", "/admin", "/webmail")).toBe("/webmail/de/settings");
  });

  it.each([
    ["the home mount (/webmail, setup included)", "/webmail"],
    ["a bundle on another home mount (/bulwark)", "/bulwark"],
    ["no mounted Lite bundle (the app's own /admin and /setup routes)", null],
  ])("leaves %s to the app's router", (_what, mount) => {
    expect(crossMountHref("/settings", "en", mount, "/webmail")).toBeNull();
  });

  it("does nothing without a usable home mount", () => {
    expect(crossMountHref("/settings", "en", "/admin", null)).toBeNull();
    expect(crossMountHref("/settings", "en", "/admin", "/admin")).toBeNull();
  });
});
