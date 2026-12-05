"use client";

import { useEffect } from "react";
import { startWindowSync } from "@/lib/popout/window-sync";

/** See lib/popout/window-sync.ts. */
export function WindowSyncHost() {
  useEffect(() => startWindowSync(), []);
  return null;
}
