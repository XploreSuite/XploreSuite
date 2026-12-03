// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";

// Radix: the trigger is a button with aria-expanded / aria-controls; Enter and Space toggle.
// Style the content's open/closed look through data-state.

const Collapsible = CollapsiblePrimitive.Root;
const CollapsibleTrigger = CollapsiblePrimitive.CollapsibleTrigger;
const CollapsibleContent = CollapsiblePrimitive.CollapsibleContent;

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
