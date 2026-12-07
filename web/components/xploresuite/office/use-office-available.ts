// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { officeAvailable, useOfficeAvailabilityStore, type OfficeAvailability } from "./xs-office-availability";

/**
 * The office editor's availability for a component (xs-office-availability.ts): the answer kept for
 * the browser session at first paint, then the check's, started here once a client is signed in.
 * Every caller (the app grid, Files' New bar and its editor) shares the one check.
 */
export function useOfficeAvailable(): OfficeAvailability {
  const client = useAuthStore((s) => s.client);
  const state = useOfficeAvailabilityStore((s) => s.state);
  useEffect(() => {
    if (client) void officeAvailable(client);
  }, [client]);
  return state;
}
