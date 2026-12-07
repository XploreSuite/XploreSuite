import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Input } from '../input';

describe('Input mono', () => {
  it('marks the field data-mono only when asked', () => {
    render(
      <>
        <Input aria-label="template" mono />
        <Input aria-label="name" />
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'template' })).toHaveAttribute('data-mono', '');
    expect(screen.getByRole('textbox', { name: 'name' })).not.toHaveAttribute('data-mono');
  });

  it('draws data-mono in the theme mono font (styles/inputs.css)', () => {
    const css = readFileSync(path.resolve(__dirname, '../styles/inputs.css'), 'utf8');
    expect(css).toMatch(/\.xs-input\[data-mono\]\s*\{\s*font-family:\s*var\(--xs-font-mono\);\s*\}/);
  });
});
