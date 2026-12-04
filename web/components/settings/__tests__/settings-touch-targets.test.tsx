import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SectionNav, Select, SettingItem, SettingsSection, ToggleSwitch } from '../settings-section';

// SET-22: on the phone, settings switches (44x24), jump chips (28px) and
// selects (29px) were smaller than the 44px a finger needs (R1).
// XploreSuite: the controls are the library's; the 44px comes from its stylesheet (buttons,
// actions.css) and from settings.css for the switch and the select of a settings row.

const flat = (text: string) => text.replace(/\s+/g, ' ');
const css = readFileSync(resolve(process.cwd(), 'components/settings/settings.css'), 'utf8');
const actionsCss = readFileSync(resolve(process.cwd(), 'components/ui/styles/actions.css'), 'utf8');

describe('settings touch targets', () => {
  it('switches keep their size and get a 44px hit area', () => {
    render(<SettingItem label="Sync"><ToggleSwitch checked onChange={() => {}} /></SettingItem>);
    const sw = screen.getByRole('switch');
    expect(sw.className).toContain('xs-switch');
    expect(sw.closest('.xs-set-row-control')).not.toBeNull();
    expect(flat(css)).toMatch(/@media \(pointer: coarse\) \{ \.xs-set-row-control \.xs-switch::after \{[^}]*height: max\(100%, 44px\)/);
    expect(flat(css)).toMatch(/\[data-large-targets="on"\] \.xs-set-row-control \.xs-switch::after/);
  });

  it('jump chips get a 44px hit area', () => {
    render(
      <div>
        <SectionNav />
        <SettingsSection id="a" title="One"><span /></SettingsSection>
        <SettingsSection id="b" title="Two"><span /></SettingsSection>
      </div>
    );
    expect(screen.getByRole('button', { name: 'One' }).className).toContain('xs-btn');
    expect(flat(actionsCss)).toMatch(/@media \(pointer: coarse\) \{ \.xs-btn::after, \.xs-icon-btn::after \{[^}]*height: max\(100%, 44px\)/);
  });

  it('selects are 44px tall on a touch screen', () => {
    render(<SettingItem label="Pick"><Select value="a" onChange={() => {}} ariaLabel="Pick" options={[{ value: 'a', label: 'A' }]} /></SettingItem>);
    const select = screen.getByRole('combobox');
    expect(select.className).toContain('xs-input');
    expect(select.parentElement?.className).toContain('xs-select-native');
    expect(flat(css)).toMatch(/\.xs-set-row-control \.xs-select-native > select\.xs-input \{ min-height: 44px; \}/);
  });
});
