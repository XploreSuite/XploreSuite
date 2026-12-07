import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { SettingItem, ToggleSwitch, RadioGroup, Select, SectionNav, SettingsSection } from '../settings-section';

describe('SettingItem controls', () => {
  it('names a toggle after the row label and reports its state', () => {
    render(
      <SettingItem label="Conversation view">
        <ToggleSwitch checked onChange={() => {}} />
      </SettingItem>
    );

    const toggle = screen.getByRole('switch', { name: 'Conversation view' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('puts a glossary info button beside the label without changing the toggle name', () => {
    render(
      <SettingItem label="App passwords" term="app_password">
        <ToggleSwitch checked onChange={() => {}} />
      </SettingItem>
    );

    // The mocked translator returns keys: the button is named by glossary.what_is.
    const info = screen.getByRole('button', { name: 'what_is' });
    expect(info).toHaveAttribute('data-glossary-term', 'app_password');
    expect(info.closest('label')).toBeNull();
    expect(screen.getByRole('switch', { name: 'App passwords' })).toBeInTheDocument();
  });

  it('adds a glossary info button to a section title', () => {
    render(
      <SettingsSection title="Delegates" term="delegation">
        <p>rows</p>
      </SettingsSection>
    );
    const heading = screen.getByRole('heading', { name: 'Delegates' });
    expect(heading.parentElement?.querySelector('[data-glossary-term="delegation"]')).not.toBeNull();
  });

  it('lets an explicit ariaLabel win over the row label', () => {
    render(
      <SettingItem label="Conversation view">
        <ToggleSwitch checked={false} onChange={() => {}} ariaLabel="Group by thread" />
      </SettingItem>
    );

    expect(screen.getByRole('switch', { name: 'Group by thread' })).toHaveAttribute('aria-checked', 'false');
  });

  it('reports which option of a segmented control is active', () => {
    render(
      <SettingItem label="Density">
        <RadioGroup
          value="cosy"
          onChange={() => {}}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'cosy', label: 'Cosy' },
          ]}
        />
      </SettingItem>
    );

    expect(screen.getByRole('button', { name: 'Cosy' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('group', { name: 'Density' })).toBeTruthy();
  });

  it('names a select after the row label', () => {
    render(
      <SettingItem label="Time format">
        <Select value="24h" onChange={() => {}} options={[{ value: '24h', label: '24 hour' }]} />
      </SettingItem>
    );

    expect(screen.getByRole('combobox', { name: 'Time format' })).toBeTruthy();
  });

  it("draws the select as the library's NativeSelect and reports the picked value", () => {
    const picked: string[] = [];
    const { container } = render(
      <SettingItem label="Time format">
        <Select
          value="24h"
          className="w-40"
          onChange={(v) => picked.push(v)}
          options={[{ value: '24h', label: '24 hour' }, { value: '12h', label: '12 hour' }]}
        />
      </SettingItem>
    );

    const wrapper = container.querySelector('[data-slot="native-select"]');
    expect(wrapper).toHaveClass('xs-select-native', 'w-40');
    const select = screen.getByRole('combobox', { name: 'Time format' });
    expect(wrapper).toContainElement(select);
    expect(select).toHaveClass('xs-input');
    fireEvent.change(select, { target: { value: '12h' } });
    expect(picked).toEqual(['12h']);
  });

  it('a wide row marks itself data-wide; a plain row does not', () => {
    const { container } = render(
      <>
        <SettingItem label="File name template" wide>
          <input defaultValue="{date} {subject}" />
        </SettingItem>
        <SettingItem label="Time format">
          <Select value="24h" onChange={() => {}} options={[{ value: '24h', label: '24 hour' }]} />
        </SettingItem>
      </>
    );

    const [wide, plain] = container.querySelectorAll('.xs-set-row');
    expect(wide).toHaveAttribute('data-wide', '');
    expect(plain).not.toHaveAttribute('data-wide');
    // the wide row's field still takes the row's label as its name
    expect(screen.getByRole('textbox', { name: 'File name template' })).toBeTruthy();
    const css = readFileSync(join(process.cwd(), 'components/settings/settings.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain('.xs-set-row[data-wide] { flex-direction: column; align-items: stretch; }');
    expect(css).toContain('.xs-set-row[data-wide] .xs-set-row-control { max-width: none; }');
    expect(css).toContain('.xs-set-row[data-wide] .xs-set-row-text { padding-inline-end: 0; }');
  });

  it('an own aria-label wins over the row label', () => {
    render(
      <SettingItem label="Time format">
        <Select value="24h" onChange={() => {}} ariaLabel="Clock" options={[{ value: '24h', label: '24 hour' }]} />
      </SettingItem>
    );

    const select = screen.getByRole('combobox', { name: 'Clock' });
    expect(select).not.toHaveAttribute('aria-labelledby');
  });

  it('works standalone, outside a SettingItem', () => {
    render(<ToggleSwitch checked onChange={() => {}} ariaLabel="Standalone" />);

    expect(screen.getByRole('switch', { name: 'Standalone' })).toBeTruthy();
  });
});

describe('ToggleSwitch off state (finding 56)', () => {
  // The token of the off track's outline and knob, per scheme, against the page.
  function token(block: string, name: string): string {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    const start = css.indexOf(block);
    const end = css.indexOf('}', start);
    const match = new RegExp(`${name}:[ \\t]*(#[0-9a-f]{6})`, 'i').exec(css.slice(start, end));
    if (!match) throw new Error(`${name} not found in ${block}`);
    return match[1];
  }
  function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  it('outlines the off track and greys its knob; the on state is unchanged', () => {
    const { rerender } = render(<ToggleSwitch checked={false} onChange={() => {}} ariaLabel="Off" />);
    // XploreSuite: the library Switch (.xs-switch); its off track is outlined and its knob grey
    // in every theme (components/ui/styles), keyed on data-state.
    const off = screen.getByRole('switch');
    expect(off).toHaveClass('xs-switch');
    expect(off).toHaveAttribute('data-state', 'unchecked');
    expect(off).toHaveAttribute('aria-checked', 'false');
    rerender(<ToggleSwitch checked onChange={() => {}} ariaLabel="On" />);
    const on = screen.getByRole('switch');
    expect(on).toHaveClass('xs-switch');
    expect(on).toHaveAttribute('data-state', 'checked');
  });

  it('reaches 3:1 against the page in light and dark', () => {
    for (const block of [':root {', '.dark {']) {
      const ratio = contrast(token(block, '--color-muted-foreground'), token(block, '--color-background'));
      expect(ratio, block).toBeGreaterThanOrEqual(3);
    }
  });
});

// SET-17: the jump row read the heading's text, which holds the Advanced
// badge too ("Loading & searchAdvanced").
describe('SectionNav', () => {
  it('names each chip after its section, without the Advanced badge', () => {
    render(
      <div>
        <SectionNav />
        <SettingsSection id="list" title="Message list"><span /></SettingsSection>
        <SettingsSection id="loading" title="Loading & search" advanced><span /></SettingsSection>
      </div>
    );
    const nav = screen.getByTestId('settings-section-nav');
    expect(Array.from(nav.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Message list', 'Loading & search']);
  });
});
