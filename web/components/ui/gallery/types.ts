// SPDX-License-Identifier: AGPL-3.0-only
//
// The component gallery (/<locale>/ui): every library component in every variant and state, in one
// theme x mode (single view) or in all ten side by side (matrix view). Each group of components has
// its own file in ./sections; a section's Demo must render without app state (no stores, no JMAP)
// and must show overlays OPEN and inline (e.g. <MenuPanel>, <DialogPanel>) so screenshots and the
// static export (scripts/ui-gallery-export.mjs) show them.
import type * as React from "react";

export type GalleryGroup =
  | "Brand"
  | "App shell"
  | "Actions"
  | "Inputs"
  | "Data"
  | "Overlays"
  | "Navigation"
  | "Office chrome";

export interface GallerySection {
  /** Stable id: the anchor (#button) and the Playwright snapshot name. */
  id: string;
  title: string;
  group: GalleryGroup;
  /** One line under the title: what it is for. */
  description?: string;
  /** How many variants / sizes / states the section shows (the report counts them). */
  variants: number;
  /** Rendered once per theme scope. Must not read app stores. */
  Demo: React.ComponentType;
  /** Narrow sections fit a matrix cell; wide ones (app shell, table) get a full-width cell. */
  wide?: boolean;
}
