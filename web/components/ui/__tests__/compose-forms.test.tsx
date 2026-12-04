import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { EditorFrame } from '../compose-forms';

describe('EditorFrame', () => {
  it('draws the field frame around its editor', () => {
    render(<EditorFrame data-testid="frame"><div role="textbox" aria-label="Signature" /></EditorFrame>);
    const frame = screen.getByTestId('frame');
    expect(frame).toHaveClass('xs-compose-frame');
    expect(frame).toHaveAttribute('data-slot', 'editor-frame');
    expect(frame).not.toHaveAttribute('data-invalid');
    expect(frame).not.toHaveAttribute('data-disabled');
    expect(screen.getByRole('textbox', { name: 'Signature' })).toBeInTheDocument();
  });

  it('marks the invalid and disabled states as data attributes, and keeps layout classes', () => {
    render(<EditorFrame data-testid="frame" invalid disabled className="mt-1" />);
    const frame = screen.getByTestId('frame');
    expect(frame).toHaveAttribute('data-invalid', '');
    expect(frame).toHaveAttribute('data-disabled', '');
    expect(frame).toHaveClass('xs-compose-frame', 'mt-1');
  });
});
