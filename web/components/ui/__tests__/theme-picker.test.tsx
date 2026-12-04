import * as React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThemePicker } from '../theme-picker';
import { __resetThemeRuntimeForTests } from '../theme/theme-runtime';
import { XS_THEMES } from '../theme/themes.generated';

beforeEach(() => {
  window.localStorage.clear();
  __resetThemeRuntimeForTests();
  document.documentElement.removeAttribute('data-xs-theme');
  document.documentElement.removeAttribute('data-xs-mode');
});

describe('ThemePicker', () => {
  it('is a radio group of every theme with a live preview scope each', () => {
    const { container } = render(<ThemePicker value="calm-indigo" mode="light" applyToDocument={false} />);
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
    const cards = screen.getAllByRole('radio').filter((r) => r.classList.contains('xs-tcard'));
    expect(cards).toHaveLength(XS_THEMES.length);
    expect(screen.getByRole('radio', { name: /Calm Indigo/ })).toHaveAttribute('aria-checked', 'true');
    const scopes = container.querySelectorAll('.xs-tthumb.xs-scope');
    expect(Array.from(scopes).map((s) => s.getAttribute('data-xs-theme'))).toEqual(XS_THEMES.map((t) => t.id));
    expect(scopes[0]).toHaveAttribute('data-xs-mode', 'light');
    expect(cards.filter((c) => c.tabIndex === 0)).toHaveLength(1);
  });

  it('controlled: reports the pick and the previous theme, does not touch <html>', () => {
    const onValueChange = vi.fn();
    render(<ThemePicker value="calm-indigo" mode="light" onValueChange={onValueChange} />);
    fireEvent.click(screen.getByRole('radio', { name: /Crisp Grid/ }));
    expect(onValueChange).toHaveBeenCalledWith('crisp-grid', 'calm-indigo');
    expect(document.documentElement.getAttribute('data-xs-theme')).toBeNull();
    expect(screen.getByRole('radio', { name: /Calm Indigo/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('uncontrolled: applies through the theme runtime (html attributes, storage, event)', () => {
    const seen = vi.fn();
    window.addEventListener('xs-themechange', seen);
    render(<ThemePicker />);
    fireEvent.click(screen.getByRole('radio', { name: /Paper & Ink/ }));
    expect(document.documentElement.getAttribute('data-xs-theme')).toBe('paper-ink');
    expect(window.localStorage.getItem('xs-style')).toBe('paper-ink');
    expect(seen).toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: /Paper & Ink/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(window.localStorage.getItem('xs-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-xs-mode')).toBe('dark');
    window.removeEventListener('xs-themechange', seen);
  });

  it('arrow keys move and pick', () => {
    const onValueChange = vi.fn();
    render(<ThemePicker defaultValue="calm-indigo" defaultMode="light" applyToDocument={false} onValueChange={onValueChange} />);
    const ci = screen.getByRole('radio', { name: /Calm Indigo/ });
    ci.focus();
    fireEvent.keyDown(ci, { key: 'ArrowRight' });
    expect(onValueChange).toHaveBeenLastCalledWith('crisp-grid', 'calm-indigo');
    expect(screen.getByRole('radio', { name: /Crisp Grid/ })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('radio', { name: /Crisp Grid/ }), { key: 'End' });
    expect(onValueChange).toHaveBeenLastCalledWith(XS_THEMES[XS_THEMES.length - 1].id, 'crisp-grid');
  });

  it('locked: says so and ignores picks', () => {
    const onValueChange = vi.fn();
    const onModeChange = vi.fn();
    render(<ThemePicker value="bold-navy" mode="light" locked modeLocked onValueChange={onValueChange} onModeChange={onModeChange} />);
    expect(screen.getByRole('note')).toHaveTextContent('Set by your organisation');
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('radio', { name: /Calm Indigo/ }));
    fireEvent.keyDown(screen.getByRole('radio', { name: /Bold Navy/ }), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(onModeChange).not.toHaveBeenCalled();
  });

  it('mode: Light / Dark / System segmented control', () => {
    const onModeChange = vi.fn();
    render(<ThemePicker value="calm-indigo" mode="system" onModeChange={onModeChange} />);
    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(onModeChange).toHaveBeenCalledWith('light', 'system');
  });
});
