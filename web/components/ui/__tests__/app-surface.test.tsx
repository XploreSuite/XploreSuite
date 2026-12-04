import { createRef, type MouseEvent } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppSurface, BarButton, Fab, SkipLink, surfaceAttrs } from '../app-surface';
import { NativeSelect } from '../native-select';
import { Field } from '../field';

describe('AppSurface', () => {
  it('draws a surface with its edges and forwards the element and ref', () => {
    const ref = createRef<HTMLElement>();
    render(<AppSurface ref={ref} as="section" surface="surface2" edge={['top', 'end']} aria-label="Side" data-testid="s" />);
    const el = screen.getByTestId('s');
    expect(el.tagName).toBe('SECTION');
    expect(el).toHaveClass('xs-mailapp-pane');
    expect(el).toHaveAttribute('data-surface', 'surface2');
    expect(el).toHaveAttribute('data-edge', 'top end');
    expect(ref.current).toBe(el);
  });

  it('defaults to the pane surface with no edge', () => {
    render(<AppSurface data-testid="s" />);
    expect(screen.getByTestId('s')).toHaveAttribute('data-surface', 'surface');
    expect(screen.getByTestId('s')).not.toHaveAttribute('data-edge');
    expect(surfaceAttrs('rail', 'end')).toEqual({ 'data-surface': 'rail', 'data-edge': 'end' });
  });
});

describe('AppSurface raised', () => {
  it('marks a raised surface, and a raised card', () => {
    const { rerender } = render(<AppSurface data-testid="s" />);
    expect(screen.getByTestId('s')).not.toHaveAttribute('data-raised');
    rerender(<AppSurface data-testid="s" raised />);
    expect(screen.getByTestId('s')).toHaveAttribute('data-raised', '');
    rerender(<AppSurface data-testid="s" raised="card" />);
    expect(screen.getByTestId('s')).toHaveAttribute('data-raised', 'card');
    rerender(<AppSurface data-testid="s" raised={false} />);
    expect(screen.getByTestId('s')).not.toHaveAttribute('data-raised');
  });
});

describe('Fab', () => {
  it('is a primary button with its label, named, and folds to the icon', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Fab icon={<svg data-testid="ic" />} label="Compose" aria-label="Compose" onClick={onClick} />);
    const btn = screen.getByRole('button', { name: 'Compose' });
    expect(btn).toHaveClass('xs-btn', 'xs-mailapp-fab');
    expect(btn).toHaveAttribute('data-variant', 'primary');
    expect(btn).toHaveAttribute('data-size', 'md');
    expect(btn.textContent).toBe('Compose');
    expect(btn).not.toHaveAttribute('data-folded');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Fab icon={<svg data-testid="ic" />} label="Compose" aria-label="Compose" folded size="lg" />);
    expect(btn.textContent).toBe('');
    expect(btn).toHaveAttribute('data-folded', '');
    expect(btn).toHaveAttribute('data-size', 'lg');
    expect(screen.getByRole('button', { name: 'Compose' })).toBe(btn);
  });

  it('is reached by the keyboard', () => {
    render(<Fab icon={<svg />} aria-label="Compose" />);
    const btn = screen.getByRole('button', { name: 'Compose' });
    btn.focus();
    expect(document.activeElement).toBe(btn);
    expect(btn).toHaveAttribute('data-folded', '');
  });
});

describe('BarButton', () => {
  it('is a type=button with its tone and size, and keeps ARIA', () => {
    const onClick = vi.fn();
    render(<BarButton tone="muted" size="lg" aria-expanded={false} onClick={onClick}>Show message</BarButton>);
    const btn = screen.getByRole('button', { name: 'Show message' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).toHaveClass('xs-mailapp-barbtn');
    expect(btn).toHaveAttribute('data-tone', 'muted');
    expect(btn).toHaveAttribute('data-size', 'lg');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('has no tone or size attributes by default', () => {
    render(<BarButton>Continue draft</BarButton>);
    const btn = screen.getByRole('button', { name: 'Continue draft' });
    expect(btn).not.toHaveAttribute('data-tone');
    expect(btn).not.toHaveAttribute('data-size');
  });
});

describe('SkipLink', () => {
  it('is a link to the target, focusable, with its click handler', () => {
    const onClick = vi.fn((e: MouseEvent) => e.preventDefault());
    render(<SkipLink href="#message-list" onClick={onClick}>Skip to the list</SkipLink>);
    const link = screen.getByRole('link', { name: 'Skip to the list' });
    expect(link).toHaveAttribute('href', '#message-list');
    expect(link).toHaveClass('xs-mailapp-skip');
    link.focus();
    expect(document.activeElement).toBe(link);
    fireEvent.click(link);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('NativeSelect', () => {
  it('is a labelled native select drawn as the library field', () => {
    const onChange = vi.fn();
    render(
      <NativeSelect aria-label="Search in" size="sm" value="b" onChange={onChange}>
        <option value="">All</option>
        <option value="b">Inbox</option>
        <optgroup label="Shared"><option value="c">Orders</option></optgroup>
      </NativeSelect>,
    );
    const select = screen.getByRole('combobox', { name: 'Search in' }) as HTMLSelectElement;
    expect(select).toHaveClass('xs-input');
    expect(select).toHaveAttribute('data-size', 'sm');
    expect(select.parentElement).toHaveClass('xs-select-native');
    expect(select.value).toBe('b');
    fireEvent.change(select, { target: { value: 'c' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('takes its label and id from a Field, and can be disabled', () => {
    render(
      <Field label="Folder">
        <NativeSelect disabled defaultValue="a"><option value="a">Orders</option></NativeSelect>
      </Field>,
    );
    const select = screen.getByRole('combobox', { name: 'Folder' });
    expect(select).toBeDisabled();
  });
});
