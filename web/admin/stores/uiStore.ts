/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { create } from 'zustand';

// XploreSuite: no theme of the console's own. The web app's theme (the shared
// XploreSuite bar's toggle, XsThemeBridge) sets html.dark / html.light for every
// page, the console included, so this store no longer keeps, persists or applies one.

interface UIState {
  sidebarOpen: boolean;
  activeSection: string;

  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setActiveSection: (section: string) => void;
}

export const useUIStore = create<UIState>()((set, get) => ({
  sidebarOpen: typeof window !== 'undefined' ? (window.matchMedia?.('(min-width: 768px)').matches ?? true) : true,
  activeSection: '',

  toggleSidebar: () => {
    set({ sidebarOpen: !get().sidebarOpen });
  },

  setSidebarOpen: (open) => {
    set({ sidebarOpen: open });
  },

  setActiveSection: (section) => {
    set({ activeSection: section });
  },
}));
