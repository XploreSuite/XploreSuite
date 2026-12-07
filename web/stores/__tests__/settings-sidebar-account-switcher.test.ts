import { beforeEach, describe, expect, it } from 'vitest';
import { migrateSettings, useSettingsStore } from '../settings-store';

// v19: the folder sidebar's account switcher is gone, and its setting with it. A user who chose
// it gets the account list on the rail (the one opt-in left), unless they set that list
// themselves; the old key and its "chosen" mark go either way (locally, in an import or in the
// synced copy on the server).

const migrate = (state: Record<string, unknown>, version = 18) =>
  migrateSettings(state, version) as unknown as Record<string, unknown>;

beforeEach(() => {
  useSettingsStore.getState().resetToDefaults();
});

describe('retired sidebar account switcher setting', () => {
  it('is not a setting any more', () => {
    expect('sidebarAccountSwitcher' in useSettingsStore.getState()).toBe(false);
    expect(JSON.parse(useSettingsStore.getState().exportSettings())).not.toHaveProperty('sidebarAccountSwitcher');
  });

  it('turns the rail account list on for a user who chose the switcher, and marks it chosen', () => {
    const out = migrate({ sidebarAccountSwitcher: true, showRailAccountList: false, explicitSettings: ['sidebarAccountSwitcher', 'density'] });
    expect(out.showRailAccountList).toBe(true);
    expect(out).not.toHaveProperty('sidebarAccountSwitcher');
    expect(out.explicitSettings).toEqual(['density', 'showRailAccountList']);
  });

  it('leaves the rail alone when the switcher was chosen off', () => {
    const out = migrate({ sidebarAccountSwitcher: false, showRailAccountList: false, explicitSettings: ['sidebarAccountSwitcher'] });
    expect(out.showRailAccountList).toBe(false);
    expect(out).not.toHaveProperty('sidebarAccountSwitcher');
    expect(out.explicitSettings).toEqual([]);
  });

  it('leaves the rail alone when the switcher was on only by default (never chosen)', () => {
    const out = migrate({ sidebarAccountSwitcher: true, showRailAccountList: false, explicitSettings: [] });
    expect(out.showRailAccountList).toBe(false);
    expect(out).not.toHaveProperty('sidebarAccountSwitcher');
    expect(out.explicitSettings).toEqual([]);
  });

  it('treats an "on" from before explicit settings (v8) as the default', () => {
    const out = migrate({ sidebarAccountSwitcher: true, showRailAccountList: false }, 7);
    expect(out.showRailAccountList).toBe(false);
    expect(out).not.toHaveProperty('sidebarAccountSwitcher');
    expect(out.explicitSettings).not.toContain('sidebarAccountSwitcher');
  });

  it('changes nothing without the old key', () => {
    const before = { showRailAccountList: false, density: 'compact', explicitSettings: ['density'] };
    const out = migrate({ ...before, explicitSettings: [...before.explicitSettings] });
    expect(out.showRailAccountList).toBe(false);
    expect(out.explicitSettings).toEqual(['density']);
    expect(out).not.toHaveProperty('sidebarAccountSwitcher');
  });

  it('keeps a rail account list the user set themselves', () => {
    const out = migrate({ sidebarAccountSwitcher: true, showRailAccountList: false, explicitSettings: ['sidebarAccountSwitcher', 'showRailAccountList'] });
    expect(out.showRailAccountList).toBe(false);
    expect(out).not.toHaveProperty('sidebarAccountSwitcher');
    expect(out.explicitSettings).toEqual(['showRailAccountList']);
  });

  it('bumps the stored version so settings saved by the last build migrate too', () => {
    expect(useSettingsStore.persist.getOptions().version).toBeGreaterThanOrEqual(19);
  });

  it('migrates a store saved in this browser by the last build when the page loads', async () => {
    localStorage.setItem('settings-storage', JSON.stringify({
      state: { sidebarAccountSwitcher: true, showRailAccountList: false, explicitSettings: ['sidebarAccountSwitcher'] },
      version: 18,
    }));
    try {
      await useSettingsStore.persist.rehydrate();
      const state = useSettingsStore.getState() as unknown as Record<string, unknown>;
      expect(state.showRailAccountList).toBe(true);
      expect(state).not.toHaveProperty('sidebarAccountSwitcher');
      expect(state.explicitSettings).toContain('showRailAccountList');
      expect(state.explicitSettings).not.toContain('sidebarAccountSwitcher');
      expect(localStorage.getItem('settings-storage')).not.toContain('sidebarAccountSwitcher');
    } finally {
      localStorage.removeItem('settings-storage');
    }
  });

  it('migrates an import or server copy from an older build the same way', () => {
    const chosen = { sidebarAccountSwitcher: true, showRailAccountList: false, explicitSettings: ['sidebarAccountSwitcher'] };
    expect(useSettingsStore.getState().importSettings(JSON.stringify(chosen))).toBe(true);
    let state = useSettingsStore.getState() as unknown as Record<string, unknown>;
    expect(state.showRailAccountList).toBe(true);
    expect(state).not.toHaveProperty('sidebarAccountSwitcher');
    expect(state.explicitSettings).not.toContain('sidebarAccountSwitcher');

    useSettingsStore.getState().resetToDefaults();
    expect(useSettingsStore.getState().importSettings(JSON.stringify({ sidebarAccountSwitcher: true, explicitSettings: [] }))).toBe(true);
    state = useSettingsStore.getState() as unknown as Record<string, unknown>;
    expect(state.showRailAccountList).toBe(false);
    expect(state).not.toHaveProperty('sidebarAccountSwitcher');
  });
});
