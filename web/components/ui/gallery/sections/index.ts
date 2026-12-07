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
import { sections as listParts } from "./list-parts";
import { sections as listToolbars } from "./list-toolbars";
import { sections as listPickers } from "./list-pickers";
import { sections as panes } from "./panes";
import { sections as reader } from "./reader";
import { sections as textRoles } from "./text-roles";
import { sections as compose } from "./compose";
import { sections as mailDialogs } from "./mail-dialogs";
import { sections as mailApp } from "./mail-app";
import { sections as mailShell } from "./mail-shell";
import { sections as composeForms } from "./compose-forms";
import { sections as editorToolbarSections } from "./editor-toolbar";
import { sections as conversation } from "./conversation";
import { sections as tasks } from "./tasks";
import { sections as calendarEditor } from "./calendar-editor";
import { sections as contactsEditor } from "./contacts-editor";
import { sections as contacts } from "./contacts";
import { sections as contactsList } from "./contacts-list";
import { sections as calendarGrid } from "./calendar-grid";
import { sections as filesDialogs } from "./files-dialogs";
import { sections as filesSide } from "./files-side";
import { sections as fileList } from "./file-list";
import { sections as settingsParts } from "./settings-parts";
import { sections as sketch } from "./sketch";

export const GALLERY_SECTIONS: GallerySection[] = [...brand, ...shell, ...actions, ...inputs, ...data, ...overlays, ...navigation, ...office, ...listParts, ...listToolbars, ...tasks, ...listPickers, ...panes, ...reader, ...textRoles, ...compose, ...mailDialogs, ...mailApp, ...mailShell, ...composeForms, ...editorToolbarSections, ...conversation, ...calendarEditor, ...calendarGrid, ...contactsEditor, ...contacts, ...contactsList, ...filesDialogs, ...filesSide, ...fileList, ...settingsParts, ...sketch];
