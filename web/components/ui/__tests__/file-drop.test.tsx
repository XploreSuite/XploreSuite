// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileDrop, fileMatchesAccept, formatFileSize } from '../file-drop';
import { Field } from '../field';

function file(name: string, size: number, type: string) {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

const fileInput = (c: HTMLElement) => c.querySelector('input[type="file"]') as HTMLInputElement;

describe('FileDrop', () => {
  it('is a button named by its Field that opens the file picker on click', () => {
    const { container } = render(<Field label="Supplier quote" hint="PDF up to 10 MB"><FileDrop /></Field>);
    const zone = screen.getByRole('button', { name: /Supplier quote/ });
    expect(zone).toHaveAccessibleDescription('PDF up to 10 MB');
    const click = vi.spyOn(fileInput(container), 'click');
    fireEvent.click(zone);
    expect(click).toHaveBeenCalled();
    // The input itself is out of the tab order; the zone is the control.
    expect(fileInput(container)).toHaveAttribute('tabindex', '-1');
  });

  it('takes files from the picker and lists them with sizes and a remove button', () => {
    const onFilesChange = vi.fn();
    const { container } = render(<FileDrop aria-label="Files" multiple onFilesChange={onFilesChange} />);
    fireEvent.change(fileInput(container), { target: { files: [file('quote.pdf', 842_000, 'application/pdf')] } });
    expect(onFilesChange).toHaveBeenLastCalledWith([expect.objectContaining({ name: 'quote.pdf' })]);
    const list = screen.getByRole('list', { name: 'chosen_files' });
    expect(list).toHaveTextContent('quote.pdf');
    expect(list).toHaveTextContent(formatFileSize(842_000));
    fireEvent.click(screen.getByRole('button', { name: 'remove_file' }));
    expect(onFilesChange).toHaveBeenLastCalledWith([]);
    expect(screen.queryByRole('list', { name: 'chosen_files' })).toBeNull();
  });

  it('turns away wrong types and large files with an announced message tied to the zone', () => {
    const onReject = vi.fn();
    const onFilesChange = vi.fn();
    const { container } = render(
      <FileDrop aria-label="Quote" multiple accept=".pdf,image/*" maxSize={1000} onReject={onReject} onFilesChange={onFilesChange} />,
    );
    fireEvent.change(fileInput(container), {
      target: { files: [file('a.zip', 10, 'application/zip'), file('b.pdf', 5000, 'application/pdf'), file('c.png', 10, 'image/png')] },
    });
    expect(onReject).toHaveBeenCalledWith([
      expect.objectContaining({ reason: 'type' }),
      expect.objectContaining({ reason: 'size' }),
    ]);
    expect(onFilesChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'c.png' })]);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('file_wrong_type');
    expect(alert).toHaveTextContent('file_too_large');
    const zone = screen.getByRole('button', { name: 'Quote' });
    expect(zone).toHaveAttribute('data-invalid');
    expect(zone.getAttribute('aria-describedby')).toContain(alert.id);
  });

  it('keeps one file without multiple, and turns away the rest', () => {
    const onFilesChange = vi.fn();
    const { container } = render(<FileDrop aria-label="Logo" onFilesChange={onFilesChange} />);
    fireEvent.change(fileInput(container), { target: { files: [file('a.png', 1, 'image/png'), file('b.png', 1, 'image/png')] } });
    expect(onFilesChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'a.png' })]);
    expect(screen.getByRole('alert')).toHaveTextContent('file_only_one');
  });

  it('draws the drag-over state and takes dropped files', () => {
    const onFilesChange = vi.fn();
    render(<FileDrop aria-label="Drop" onFilesChange={onFilesChange} />);
    const zone = screen.getByRole('button', { name: 'Drop' });
    const dataTransfer = { types: ['Files'], files: [file('d.pdf', 1, 'application/pdf')], dropEffect: 'none' };
    fireEvent.dragEnter(zone, { dataTransfer });
    expect(zone).toHaveAttribute('data-dragging');
    fireEvent.dragLeave(zone, { dataTransfer });
    expect(zone).not.toHaveAttribute('data-dragging');
    fireEvent.dragEnter(zone, { dataTransfer });
    fireEvent.drop(zone, { dataTransfer });
    expect(zone).not.toHaveAttribute('data-dragging');
    expect(onFilesChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'd.pdf' })]);
  });

  it('does nothing while disabled', () => {
    render(<FileDrop aria-label="Off" disabled />);
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled();
  });

  it('matches accept rules by extension, wildcard and exact type', () => {
    expect(fileMatchesAccept(file('A.PDF', 1, ''), '.pdf')).toBe(true);
    expect(fileMatchesAccept(file('x.jpg', 1, 'image/jpeg'), 'image/*')).toBe(true);
    expect(fileMatchesAccept(file('x.jpg', 1, 'image/jpeg'), 'image/png')).toBe(false);
    expect(fileMatchesAccept(file('x', 1, ''), undefined)).toBe(true);
  });

  it('filterOnly: accept filters the picker but every file reaches the screen, which checks it', () => {
    const onReject = vi.fn();
    const onFilesChange = vi.fn();
    const { container } = render(
      <FileDrop aria-label="Calendar file" accept=".ics,.ical" filterOnly onReject={onReject} onFilesChange={onFilesChange} />,
    );
    expect(fileInput(container)).toHaveAttribute('accept', '.ics,.ical');
    fireEvent.change(fileInput(container), { target: { files: [file('agenda.pdf', 10, 'application/pdf')] } });
    expect(onFilesChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'agenda.pdf' })]);
    expect(onReject).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('filterOnly still applies the size limit', () => {
    const onReject = vi.fn();
    const { container } = render(<FileDrop aria-label="Calendar file" accept=".ics" filterOnly maxSize={100} onReject={onReject} />);
    fireEvent.change(fileInput(container), { target: { files: [file('big.ics', 5000, 'text/calendar')] } });
    expect(onReject).toHaveBeenCalledWith([expect.objectContaining({ reason: 'size' })]);
  });
});
