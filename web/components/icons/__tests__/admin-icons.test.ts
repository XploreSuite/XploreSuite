// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: every icon the admin console used from lucide-react has a Tabler export here,
// and every icon name the console's schema sends resolves (./schema-icons).
import { describe, it, expect } from 'vitest';
import * as icons from '../index';
import { SCHEMA_ICONS, schemaIcon, schemaIconKey } from '../schema-icons';

// The lucide names the admin console imported (without their "Icon" suffix), before the switch.
const ADMIN_ICON_NAMES = ['Activity', 'AlarmClock', 'AlertTriangle', 'AppWindow', 'Archive', 'ArrowLeft', 'ArrowRight', 'ArrowUpDown', 'Ban', 'Boxes', 'Brain', 'Bug', 'Building2', 'Cable', 'Calendar', 'CalendarRange', 'ChartLine', 'Check', 'ChevronDown', 'ChevronLeft', 'ChevronRight', 'ChevronsUpDown', 'ChevronUp', 'Circle', 'CircleAlert', 'CircleCheck', 'CircleUser', 'CircleX', 'Clock', 'Contact', 'Copy', 'Database', 'Download', 'Eye', 'EyeOff', 'FileCheck', 'FileCode', 'FileText', 'Filter', 'Fingerprint', 'FingerprintPattern', 'Folder', 'Gauge', 'Globe', 'GripVertical', 'HardDrive', 'HelpCircle', 'Hourglass', 'Inbox', 'KeyRound', 'KeySquare', 'Layers', 'LayoutDashboard', 'List', 'ListChecks', 'ListOrdered', 'ListTodo', 'ListTree', 'Loader2', 'LocateFixed', 'Lock', 'LockKeyhole', 'LogOut', 'Mail', 'MailMinus', 'MailX', 'MemoryStick', 'Menu', 'Monitor', 'MoreHorizontal', 'Network', 'Phone', 'Plane', 'Play', 'Plus', 'RefreshCw', 'Rocket', 'RotateCcw', 'RotateCw', 'Route', 'Scissors', 'Search', 'SearchCode', 'SearchX', 'Send', 'Server', 'Settings', 'ShieldAlert', 'ShieldCheck', 'ShieldOff', 'ShieldX', 'SlidersHorizontal', 'Sparkles', 'StopCircle', 'Timer', 'TimerOff', 'Trash2', 'TriangleAlert', 'Unlock', 'Upload', 'User', 'Users', 'X', 'Zap'];

// The schema icon names of the upstream console's icons.generated.ts.
const SCHEMA_NAMES = ['activity', 'alarm-clock', 'app-window', 'archive', 'ban', 'boxes', 'brain', 'building-2', 'cable', 'calendar', 'chart-line', 'circle-user', 'circle-x', 'clock', 'contact', 'database', 'download', 'file-check', 'file-code', 'file-text', 'filter', 'fingerprint', 'folder', 'gauge', 'globe', 'hard-drive', 'hourglass', 'inbox', 'key-round', 'key-square', 'layers', 'layout-dashboard', 'list-checks', 'list-ordered', 'list-todo', 'list-tree', 'lock', 'lock-keyhole', 'mail', 'mail-minus', 'mail-x', 'memory-stick', 'monitor', 'network', 'phone', 'plane', 'rotate-cw', 'route', 'scissors', 'search', 'search-code', 'search-x', 'send', 'server', 'settings', 'shield-alert', 'shield-check', 'shield-x', 'sliders-horizontal', 'timer', 'timer-off', 'trash-2', 'triangle-alert', 'unlock', 'upload', 'users', 'zap'];

describe('admin console icons', () => {
  it.each(ADMIN_ICON_NAMES)('%s is exported', (name) => {
    const icon = (icons as Record<string, unknown>)[name];
    expect(icon, name).toBeTruthy();
    expect(['function', 'object']).toContain(typeof icon);
  });

  it('maps every schema icon name', () => {
    expect(Object.keys(SCHEMA_ICONS).sort()).toEqual([...SCHEMA_NAMES].sort());
    for (const name of SCHEMA_NAMES) expect(schemaIcon(name), name).toBeTruthy();
  });

  it('reads PascalCase names and gives undefined for unknown ones', () => {
    expect(schemaIconKey('ShieldCheck')).toBe('shield-check');
    expect(schemaIcon('ShieldCheck')).toBe(SCHEMA_ICONS['shield-check']);
    expect(schemaIcon('no-such-icon')).toBeUndefined();
    expect(schemaIcon('')).toBeUndefined();
    expect(schemaIcon(null)).toBeUndefined();
    expect(schemaIcon('constructor')).toBeUndefined();
  });
});
