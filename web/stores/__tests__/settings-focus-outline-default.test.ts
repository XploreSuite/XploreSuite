import { beforeEach, describe, it, expect } from 'vitest';
import { useSettingsStore, migrateSettings } from '../settings-store';

// XploreSuite: the keyboard focus outline is Normal by default (v18). It was Off from v16 (upstream);
// Off that the user never picked turns back to Normal, Off they picked stays.

const migrate = (state: Record<string, unknown>, version: number) =>
  migrateSettings(state, version) as unknown as Record<string, unknown>;

describe('focus outline default', () => {
  beforeEach(() => {
    useSettingsStore.getState().resetToDefaults();
  });

  it('is Normal on a fresh install', () => {
    expect(useSettingsStore.getState().focusRing).toBe('normal');
  });

  it('runs for state stored before the default changed back', () => {
    expect(useSettingsStore.persist.getOptions().version).toBeGreaterThanOrEqual(18);
  });

  it('turns the outline back on for someone who never chose Off', () => {
    expect(migrate({ focusRing: 'off', explicitSettings: [] }, 17).focusRing).toBe('normal');
  });

  it('keeps Off that the user chose', () => {
    expect(migrate({ focusRing: 'off', explicitSettings: ['focusRing'] }, 17).focusRing).toBe('off');
  });

  it('keeps Normal, Thick and Extra thick', () => {
    expect(migrate({ focusRing: 'normal', explicitSettings: [] }, 17).focusRing).toBe('normal');
    expect(migrate({ focusRing: 'thick', explicitSettings: [] }, 15).focusRing).toBe('thick');
    expect(migrate({ focusRing: 'extra', explicitSettings: ['focusRing'] }, 15).focusRing).toBe('extra');
  });

  it('turns the outline back on in a server copy or export from an older build', () => {
    const store = useSettingsStore.getState();
    expect(store.importSettings(JSON.stringify({ focusRing: 'off', explicitSettings: [] }))).toBe(true);
    expect(useSettingsStore.getState().focusRing).toBe('normal');
  });

  it('marks Off on <html> as chosen once the user picks it, and Normal (no attribute) after a reset', () => {
    const html = document.documentElement;
    expect(html.dataset.focusRing).toBeUndefined();
    useSettingsStore.getState().updateSetting('focusRing', 'off');
    expect(html.dataset.focusRing).toBe('off');
    expect(html.dataset.focusRingChosen).toBe('on');
    useSettingsStore.getState().resetSettings(['focusRing']);
    expect(html.dataset.focusRing).toBeUndefined();
    expect(html.dataset.focusRingChosen).toBeUndefined();
  });
});
