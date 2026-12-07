// SPDX-License-Identifier: AGPL-3.0-only
// Docs, Sheets and Slides follow the office editor's availability (use-office-available.ts): offered
// while it is present or not yet known (the kept answer is read at first paint), dropped once the
// server is found without it.
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/stores/auth-store";
import { usePolicyStore } from "@/stores/policy-store";

const office = vi.hoisted(() => ({ state: "unknown" as "present" | "absent" | "unknown" }));
vi.mock("@/components/xploresuite/office/use-office-available", () => ({ useOfficeAvailable: () => office.state }));
vi.mock("@/components/xploresuite/office/xs-office", () => ({ isXsOfficeEnabled: () => true }));
vi.mock("@/hooks/use-stalwart-admin", () => ({ useStalwartAdmin: () => false }));

const { useSuiteAppAvailability } = await import("../suite-apps");

const before = useAuthStore.getState().client;
afterEach(() => useAuthStore.setState({ client: before }));

describe("the office apps in the grid", () => {
  it.each([
    ["present", true],
    ["unknown", true],
    ["absent", false],
  ] as const)("office %s: Docs, Sheets and Slides %s", (state, shown) => {
    office.state = state;
    useAuthStore.setState({ client: { supportsContacts: () => true, supportsFiles: () => true } as never });
    vi.spyOn(usePolicyStore.getState(), "isFeatureEnabled").mockReturnValue(true);
    const { result } = renderHook(() => useSuiteAppAvailability());
    expect(result.current.files).toBe(true);
    expect([result.current.docs, result.current.sheets, result.current.slides]).toEqual([shown, shown, shown]);
  });
});
