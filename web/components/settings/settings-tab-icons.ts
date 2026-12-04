import {
  Accessibility,
  Palette,
  User,
  Shield,
  PalmtreeIcon,
  Calendar,
  Filter,
  FolderOpen,
  FolderSync,
  HardDrive,
  BookUser,
  Bell,
  Puzzle,
  BookOpen,
  PenLine,
  LayoutList,
  Database,
  Users,
  RotateCcw,
  CloudOff,
  Info,
  Key,
  Monitor,
  Wrench,
  Languages,
  FileText,
  type AppIcon,
} from '@/components/icons';
import type { SettingsSearchTab } from '@/lib/settings-search';
import { SETTINGS_NAV, type SettingsNavGroup } from '@/lib/settings-routes';

/**
 * The icon of each settings page in the nav. Shared by the settings page and
 * its boot skeleton (components/boot-skeleton/settings-skeleton.tsx), which
 * draws the same icons before any script runs.
 */
export const SETTINGS_TAB_ICONS: Record<SettingsSearchTab, AppIcon> = {
  account: User,
  general: Languages,
  notifications: Bell,
  appearance: Palette,
  accessibility: Accessibility,
  message_list: LayoutList,
  reading: BookOpen,
  composing: PenLine,
  vacation: PalmtreeIcon,
  filters: Filter,
  organize: FolderOpen,
  security: Key,
  sharing: Users,
  recovery: RotateCcw,
  calendar: Calendar,
  contacts: BookUser,
  files: HardDrive,
  files_sync: FolderSync,
  addons: Puzzle,
  offline: CloudOff,
  privacy: Shield,
  backup: Database,
  desktop: Monitor,
  troubleshooting: Wrench,
  about: Info,
  office: FileText,
};

export type SettingsTabGroup = SettingsNavGroup;

/**
 * The settings nav in order, by group, with every page a server can offer
 * (lib/settings-routes.ts SETTINGS_NAV, without Mail's heading row). The
 * settings page leaves out what the account or the admin doesn't have (see
 * the `tabs` list in settings-app.tsx); the skeleton hides those rows from
 * the last session's hints.
 */
export const SETTINGS_NAV_GROUPS: readonly { group: SettingsTabGroup; tabs: readonly SettingsSearchTab[] }[] = SETTINGS_NAV.map(
  ({ group, entries }) => ({ group, tabs: entries.filter((e): e is SettingsSearchTab => e !== 'mail') }),
);
