import { describe, it, expect, beforeEach } from 'vitest';
import { useSettingsStore } from '../settings-store';

// XploreSuite: Settings > Language & region > Paper size (lib/paper-size.ts) is an account setting:
// it goes out with the synced settings, comes back from the server or an import, and survives a reload.
describe('the paper size setting', () => {
  beforeEach(() => {
    useSettingsStore.setState({ paperSize: 'auto' });
  });

  it("comes from the account's synced settings (another device chose it)", () => {
    useSettingsStore.getState().importSettings(JSON.stringify({ paperSize: 'a4' }), { serverAccountId: 'a@h' });
    expect(useSettingsStore.getState().paperSize).toBe('a4');
  });

  it('a choice made here goes out with the synced settings and back in through an import', () => {
    useSettingsStore.getState().updateSetting('paperSize', 'letter');
    const synced = JSON.parse(useSettingsStore.getState().exportSettings({ forSync: true }));
    expect(synced.paperSize).toBe('letter');
    // a server copy older than this change does not undo it
    useSettingsStore.getState().importSettings(JSON.stringify({ paperSize: 'a4' }), { serverAccountId: 'a@h' });
    expect(useSettingsStore.getState().paperSize).toBe('letter');
    useSettingsStore.setState({ paperSize: 'auto' });
    useSettingsStore.getState().importSettings(JSON.stringify(synced));
    expect(useSettingsStore.getState().paperSize).toBe('letter');
  });

  it('ignores a value this build does not know (a newer build, a hand-edited file)', () => {
    useSettingsStore.setState({ paperSize: 'a4' });
    useSettingsStore.getState().importSettings(JSON.stringify({ paperSize: 'legal' }));
    expect(useSettingsStore.getState().paperSize).toBe('a4');
    useSettingsStore.getState().importSettings(JSON.stringify({ paperSize: 'legal' }), { serverAccountId: 'a@h' });
    expect(useSettingsStore.getState().paperSize).toBe('a4');
  });

  it('survives a reload, and an unknown stored value is put back to Auto', async () => {
    const version = useSettingsStore.persist.getOptions().version;
    try {
      localStorage.setItem('settings-storage', JSON.stringify({ state: { paperSize: 'letter' }, version }));
      await useSettingsStore.persist.rehydrate();
      expect(useSettingsStore.getState().paperSize).toBe('letter');
      localStorage.setItem('settings-storage', JSON.stringify({ state: { paperSize: 'legal' }, version }));
      await useSettingsStore.persist.rehydrate();
      expect(useSettingsStore.getState().paperSize).toBe('auto');
    } finally {
      localStorage.removeItem('settings-storage');
    }
  });

  it('is Auto by default', () => {
    useSettingsStore.setState({ paperSize: 'letter' });
    useSettingsStore.getState().resetToDefaults();
    expect(useSettingsStore.getState().paperSize).toBe('auto');
  });
});
