import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Button } from '../button';

describe('Button', () => {
  it('renders with children text', () => {
    render(<Button>Click me</Button>);
    expect(screen.getByText('Click me')).toBeInTheDocument();
  });

  it('handles click events', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Click</Button>);
    fireEvent.click(screen.getByText('Click'));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('applies disabled state', () => {
    render(<Button disabled>Disabled</Button>);
    expect(screen.getByText('Disabled')).toBeDisabled();
  });

  it('renders different variants without errors', () => {
    const { rerender } = render(<Button variant="default">Default</Button>);
    expect(screen.getByText('Default')).toBeInTheDocument();

    rerender(<Button variant="ghost">Ghost</Button>);
    expect(screen.getByText('Ghost')).toBeInTheDocument();

    rerender(<Button variant="outline">Outline</Button>);
    expect(screen.getByText('Outline')).toBeInTheDocument();

    rerender(<Button variant="destructive">Destructive</Button>);
    expect(screen.getByText('Destructive')).toBeInTheDocument();
  });

  it('draws sm / md / lg and square icon sizes; older size names map onto them', () => {
    const { rerender } = render(<Button size="xs">Dense</Button>);
    expect(screen.getByText('Dense')).toHaveAttribute('data-size', 'sm');
    rerender(<Button size="icon-sm" aria-label="Small" />);
    expect(screen.getByLabelText('Small')).toHaveAttribute('data-size', 'sm');
    expect(screen.getByLabelText('Small')).toHaveAttribute('data-icon-only');
    rerender(<Button size="icon-lg" aria-label="Large" />);
    expect(screen.getByLabelText('Large')).toHaveAttribute('data-size', 'lg');
    rerender(<Button size="lg">Big</Button>);
    expect(screen.getByText('Big')).not.toHaveAttribute('data-icon-only');
  });

  it('keeps a native button type unless one is given (a Button in a form still submits)', () => {
    render(<form><Button>Send</Button><Button type="button">Other</Button></form>);
    expect(screen.getByText('Send')).not.toHaveAttribute('type');
    expect(screen.getByText('Other')).toHaveAttribute('type', 'button');
  });

  it('takes layout classes from the caller', () => {
    render(<Button className="absolute bottom-4" aria-label="Fab" />);
    const button = screen.getByLabelText('Fab');
    expect(button).toHaveClass('xs-btn', 'absolute', 'bottom-4');
  });

  it('carries tone as data-tone only when set', () => {
    render(<><Button variant="quiet" tone="muted">Clear selection</Button><Button>Send</Button></>);
    expect(screen.getByText('Clear selection')).toHaveAttribute('data-tone', 'muted');
    expect(screen.getByText('Send')).not.toHaveAttribute('data-tone');
  });

  // Neutral until chosen: styles/actions.css colours a tone only with aria-pressed="true".
  it('carries the status tones ok / warn / bad, filled only when pressed (the chosen answer)', () => {
    render(
      <>
        <Button variant="secondary" tone="ok" aria-pressed>Accept</Button>
        <Button variant="secondary" tone="warn" aria-pressed={false}>Maybe</Button>
        <Button variant="secondary" tone="bad" aria-pressed={false}>Decline</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Accept' })).toHaveAttribute('data-tone', 'ok');
    expect(screen.getByRole('button', { name: 'Accept' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Maybe' })).toHaveAttribute('data-tone', 'warn');
    expect(screen.getByRole('button', { name: 'Decline' })).toHaveAttribute('data-tone', 'bad');
    expect(screen.getByRole('button', { name: 'Decline' })).toHaveAttribute('data-variant', 'secondary');
  });

  it('row: a start-aligned row action among detail rows', () => {
    render(<Button variant="quiet" tone="muted" row>Add a note</Button>);
    const b = screen.getByRole('button', { name: 'Add a note' });
    expect(b).toHaveAttribute('data-row');
    expect(b).toHaveAttribute('data-tone', 'muted');
  });

  it('is not a row by default', () => {
    render(<Button variant="quiet">Add a note</Button>);
    expect(screen.getByRole('button', { name: 'Add a note' })).not.toHaveAttribute('data-row');
  });
});
