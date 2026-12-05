import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import { VerificationCodeChip } from '../verification-code-chip';
import en from '@/locales/en/common.json';

// The chip's name reads the visible code once, then what a click does (CopyChip: the action is a
// screen-reader suffix). An action string that carried the code too read it twice:
// "482913, Copy code 482913".

afterEach(cleanup);

describe('VerificationCodeChip name', () => {
  it('says the code exactly once, then the action', () => {
    // The test setup's useTranslations returns keys: the action reads as its key, "copy".
    render(<VerificationCodeChip code="482913" />);
    const chip = screen.getByTestId('verification-code-chip');
    expect(chip).toHaveAccessibleName('482913, copy');
    expect(en.email_viewer.verification_code.copy).toBe('Copy code');
    const name = chip.textContent ?? '';
    expect(name.split('482913').length - 1).toBe(1);
    expect(chip.getAttribute('aria-label')).toBeNull();
  });

  it('has a value-free action string in every locale', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const dir = join(__dirname, '..', '..', '..', 'locales');
    for (const locale of readdirSync(dir)) {
      const messages = JSON.parse(readFileSync(join(dir, locale, 'common.json'), 'utf8'));
      expect(messages.email_viewer.verification_code.copy, locale).not.toContain('{code}');
    }
  });
});
