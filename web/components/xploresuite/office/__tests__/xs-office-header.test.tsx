// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { XsOfficeHeader, iconFor, type XsOfficeHeaderProps } from '../xs-office-header';
import { XS_OFFICE_HEADER_H, checkOfficeName } from '../xs-office';
import type { ChromeState } from '../xs-office-frame-pool';

const slides: ChromeState = {
  kind: 'pptx',
  primary: [
    { id: 'undo', label: 'Undo', icon: 'undo', enabled: true },
    { id: 'redo', label: 'Redo', icon: 'redo', enabled: false },
    { id: 'slideshow', label: 'Slide Show', icon: 'play_arrow', enabled: true, menu: [
      { id: 'slideshow:fromStart', label: 'From the beginning', enabled: true },
      { id: 'slideshow:fromCurrent', label: 'From the current slide', enabled: true },
    ] },
  ],
  secondary: [
    { id: 'draw', label: 'Draw', icon: 'draw', enabled: true, on: false },
    { id: 'comments', label: 'Show comments', icon: 'comment', enabled: true, on: true },
    { id: 'pane:animation', label: 'Animations', icon: 'animation', enabled: true, on: false },
    { id: 'sidebar', label: 'Sidebar', icon: 'view_sidebar', enabled: true, on: true },
  ],
};

function setup(over: Partial<XsOfficeHeaderProps> = {}) {
  const props: XsOfficeHeaderProps = {
    titleId: 't',
    name: 'Deck.pptx',
    bound: true,
    creating: false,
    readOnly: false,
    canRename: true,
    save: { kind: 'clean' },
    chrome: slides,
    canCommand: true,
    onCommand: vi.fn(),
    onBack: vi.fn(),
    checkName: (input) => checkOfficeName(input, 'pptx', { siblings: ['Taken.pptx'], current: 'Deck.pptx' }),
    onRename: vi.fn(async () => undefined),
    showRetry: false,
    onRetry: vi.fn(),
    showSave: false,
    onSave: vi.fn(),
    canShare: true,
    onShare: vi.fn(),
    canDownload: true,
    onDownload: vi.fn(),
    ...over,
  };
  render(<XsOfficeHeader {...props} />);
  return props;
}

describe('the document header', () => {
  it('draws the editor\'s controls once, with its labels, toggle and disabled states', () => {
    const p = setup();
    expect(screen.getByTestId('xs-office-header')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Show comments' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(p.onCommand).toHaveBeenCalledWith('undo');
    fireEvent.click(screen.getByRole('button', { name: 'Show comments' }));
    expect(p.onCommand).toHaveBeenCalledWith('comments');
    // one share, one download, one back
    expect(screen.getAllByRole('button', { name: 'Share' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Download' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Back to Files' })).toHaveLength(1);
  });

  it('the slide show split button runs the show and offers its menu', async () => {
    const p = setup();
    fireEvent.click(screen.getByTitle('Slide Show'));
    expect(p.onCommand).toHaveBeenCalledWith('slideshow');
    const arrow = screen.getByRole('button', { name: 'Slide Show: more' });
    act(() => arrow.focus());
    fireEvent.keyDown(arrow, { key: 'ArrowDown' });
    const item = await screen.findByText('From the current slide');
    fireEvent.click(item);
    await waitFor(() => expect(p.onCommand).toHaveBeenCalledWith('slideshow:fromCurrent'));
  });

  it('without the editor\'s chrome (an older editor) draws no editor controls', () => {
    setup({ chrome: null });
    expect(screen.queryByTestId('xs-office-chrome-primary')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    setup({ chrome: slides, canCommand: false });
    expect(screen.queryAllByTestId('xs-office-chrome-primary')).toHaveLength(0);
  });

  it('renames on Enter, keeping the extension', async () => {
    const p = setup();
    const input = screen.getByLabelText('File name') as HTMLInputElement;
    expect(input.value).toBe('Deck');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Board review' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    await waitFor(() => expect(p.onRename).toHaveBeenCalledWith('Board review.pptx'));
  });

  it("is as tall as the warm editor's place assumes (XS_OFFICE_HEADER_H, border included)", () => {
    setup();
    const cls = screen.getByTestId('xs-office-header').className;
    expect(cls).toContain(`min-h-[calc(${XS_OFFICE_HEADER_H.replace(/\s+/g, '')})]`);
  });

  it('sizes the name field by its text (an invisible copy in the same cell), the extension right after it', () => {
    setup();
    const input = screen.getByLabelText('File name') as HTMLInputElement;
    const mirror = screen.getByTestId('xs-office-name-mirror');
    expect(mirror.textContent).toBe('Deck');
    expect(input.getAttribute('size')).toBe('1');
    // the copy and the field share one grid cell; the extension follows the box, nothing in between
    expect(mirror.parentElement).toBe(input.parentElement);
    expect(input.parentElement?.nextElementSibling).toBe(screen.getByTestId('xs-office-name-ext'));
    expect(screen.getByTestId('xs-office-name-ext').textContent).toBe('.pptx');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'A much longer name for the quarterly deck' } });
    expect(mirror.textContent).toBe('A much longer name for the quarterly deck');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(mirror.textContent).toBe('Deck');
  });

  it('Escape puts the name back and renames nothing', () => {
    const p = setup();
    const input = screen.getByLabelText('File name') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Other' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.blur(input);
    expect(input.value).toBe('Deck');
    expect(p.onRename).not.toHaveBeenCalled();
  });

  it.each([
    ['', 'Enter a name.'],
    ['a/b', 'A name cannot contain /'],
    ['taken', 'There is already a file named taken.pptx here.'],
  ])('refuses %j with a message, without a request', async (value, message) => {
    const p = setup();
    const input = screen.getByLabelText('File name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
    expect(await screen.findByTestId('xs-office-name-error')).toHaveTextContent(message);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(p.onRename).not.toHaveBeenCalled();
  });

  it('shows the server\'s refusal of a rename', async () => {
    setup({ onRename: vi.fn(async () => { throw new Error('There is already a file named X.pptx here.'); }) });
    const input = screen.getByLabelText('File name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'X' } });
    fireEvent.blur(input);
    expect(await screen.findByTestId('xs-office-name-error')).toHaveTextContent('already a file named X.pptx');
  });

  it('a read-only file has no rename field and says so', () => {
    setup({ readOnly: true });
    expect(screen.queryByLabelText('File name')).toBeNull();
    expect(screen.getByTestId('xs-office-readonly')).toBeInTheDocument();
    expect(screen.getByTestId('xs-office-status')).toHaveAttribute('data-state', 'readonly');
  });

  it.each([
    [{ kind: 'saving' } as const, 'Saving…'],
    [{ kind: 'dirty' } as const, 'Unsaved'],
    [{ kind: 'offline', message: 'Offline. Kept here.' } as const, 'Offline'],
    [{ kind: 'conflict', message: 'Changed by someone else' } as const, 'Conflict'],
    [{ kind: 'saved', at: new Date() } as const, 'Saved'],
  ])('save state %j reads "%s"', (save, label) => {
    setup({ save });
    expect(screen.getByTestId('xs-office-status')).toHaveTextContent(label);
  });

  it('a new file being made reads "Creating…"', () => {
    setup({ creating: true, bound: false, chrome: null });
    expect(screen.getByTestId('xs-office-status')).toHaveTextContent('Creating…');
  });
});

describe('iconFor', () => {
  it('maps ids, then the editor\'s hints, then a neutral icon', () => {
    expect(iconFor({ id: 'undo', icon: '' })).toBe(iconFor({ id: 'x', icon: 'undo' }));
    expect(iconFor({ id: 'pane:zzz', icon: 'zzz' })).toBeTruthy();
  });
});
