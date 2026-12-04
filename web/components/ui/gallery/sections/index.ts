// SPDX-License-Identifier: AGPL-3.0-only
// Every gallery section, in page order. Each group file is owned by one part of the library.
import type { GallerySection } from "../types";
import { sections as brand } from "./brand";
import { sections as shell } from "./shell";
import { sections as actions } from "./actions";
import { sections as inputs } from "./inputs";
import { sections as data } from "./data";
import { sections as overlays } from "./overlays";
import { sections as navigation } from "./navigation";
import { sections as office } from "./office";

export const GALLERY_SECTIONS: GallerySection[] = [...brand, ...shell, ...actions, ...inputs, ...data, ...overlays, ...navigation, ...office];
