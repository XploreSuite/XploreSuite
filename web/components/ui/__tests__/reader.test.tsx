import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  AttachmentChipButton,
  AttachmentOpen,
  AttachmentTileButton,
  ReaderAvatarButton,
  ReaderDockButton,
  ReaderFold,
  ReaderMorePanel,
  ReaderNameButton,
  ReaderNotice,
  ReaderStar,
  ReaderSubject,
} from '../reader';
import { Image, Reply, Star } from '@/components/icons';

describe('ReaderSubject', () => {
  it('is the pane heading, with the conversation layout as a style', () => {
    const { rerender } = render(<ReaderSubject>Quote: 500 kg green cardamom</ReaderSubject>);
    const h = screen.getByRole('heading', { level: 2, name: 'Quote: 500 kg green cardamom' });
    expect(h).toHaveClass('xs-reader-subject');
    expect(h).not.toHaveAttribute('data-style');
    rerender(<ReaderSubject plain>Quote</ReaderSubject>);
    expect(screen.getByRole('heading')).toHaveAttribute('data-style', 'plain');
  });
});

describe('ReaderNotice', () => {
  it('shows label, title, description and actions in the tone, the icon hidden', () => {
    const { container } = render(
      <ReaderNotice tone="warn" icon={<Image />} label="Sender check" title="Not verified" description="Be careful" actions={<button type="button">Trust</button>} />,
    );
    const notice = container.firstElementChild!;
    expect(notice).toHaveClass('xs-reader-notice');
    expect(notice).toHaveAttribute('data-tone', 'warn');
    expect(container.querySelector('.xs-reader-notice-ic')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Sender check')).toHaveClass('xs-reader-notice-label');
    expect(screen.getByText('Not verified')).toHaveClass('xs-reader-notice-title');
    expect(screen.getByText('Be careful')).toHaveClass('xs-reader-notice-desc');
    expect(screen.getByRole('button', { name: 'Trust' }).parentElement).toHaveClass('xs-reader-notice-actions');
  });

  it('defaults to info and leaves out what is not given', () => {
    const { container } = render(<ReaderNotice icon={<Image />} title="Pictures are off" />);
    expect(container.firstElementChild).toHaveAttribute('data-tone', 'info');
    expect(container.querySelector('.xs-reader-notice-label')).toBeNull();
    expect(container.querySelector('.xs-reader-notice-actions')).toBeNull();
  });
});

describe('ReaderDockButton', () => {
  it('is a named button with its icon over the label; disabled and primary', () => {
    const onClick = vi.fn();
    const { rerender } = render(<ReaderDockButton icon={<Reply />} label="Reply" onClick={onClick} />);
    const b = screen.getByRole('button', { name: 'Reply' });
    expect(b).toHaveAttribute('type', 'button');
    expect(b).toHaveClass('xs-reader-dock-btn');
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<ReaderDockButton icon={<Reply />} label="Edit" tone="primary" disabled onClick={onClick} />);
    const e = screen.getByRole('button', { name: 'Edit' });
    expect(e).toHaveAttribute('data-tone', 'primary');
    expect(e).toBeDisabled();
  });
});

describe('ReaderAvatarButton, ReaderNameButton, ReaderFold', () => {
  it('are plain buttons with the library look and pass their refs', () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <>
        <ReaderAvatarButton title="Rajesh Pillai">R</ReaderAvatarButton>
        <ReaderNameButton ref={ref} size="sm" weight="semibold">Rajesh Pillai</ReaderNameButton>
        <ReaderFold>Anil Kumar · GST invoice</ReaderFold>
      </>,
    );
    expect(screen.getByTitle('Rajesh Pillai')).toHaveClass('xs-reader-avatar-btn');
    const name = screen.getByRole('button', { name: 'Rajesh Pillai' });
    expect(ref.current).toBe(name);
    expect(name).toHaveAttribute('data-size', 'sm');
    expect(name).toHaveAttribute('data-weight', 'semibold');
    expect(screen.getByRole('button', { name: /GST invoice/ })).toHaveClass('xs-reader-fold');
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAttribute('type', 'button');
  });
});

describe('ReaderStar', () => {
  it('marks the star on or off, hidden from screen readers', () => {
    const { container, rerender } = render(<ReaderStar icon={Star} on={false} />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveClass('xs-ic', 'xs-reader-star');
    expect(svg).not.toHaveAttribute('data-on');
    rerender(<ReaderStar icon={Star} on />);
    expect(container.querySelector('svg')).toHaveAttribute('data-on');
  });
});

describe('ReaderMorePanel', () => {
  it('is a named menu, inert while out of view, sliding once allowed', () => {
    const { rerender } = render(<ReaderMorePanel open={false} label="More actions"><button type="button" role="menuitem">Archive</button></ReaderMorePanel>);
    const panel = screen.getByRole('menu', { name: 'More actions', hidden: true });
    expect(panel).toHaveAttribute('data-open', 'false');
    expect(panel).toHaveAttribute('inert');
    expect(panel).not.toHaveAttribute('data-animate');
    rerender(<ReaderMorePanel open animate label="More actions"><button type="button" role="menuitem">Archive</button></ReaderMorePanel>);
    const open = screen.getByRole('menu', { name: 'More actions' });
    expect(open).toHaveAttribute('data-open', 'true');
    expect(open).not.toHaveAttribute('inert');
    expect(open).toHaveAttribute('data-animate');
  });
});

describe('attachment parts', () => {
  it('is named by the file name on screen first, then what a click does (WCAG 2.5.3)', () => {
    render(<AttachmentOpen action="Download"><span>Invoice KS-2291.pdf</span> <span>184 KB</span></AttachmentOpen>);
    const button = screen.getByRole('button');
    expect(button).toHaveAccessibleName('Invoice KS-2291.pdf 184 KB, Download');
    expect(button).not.toHaveAttribute('aria-label');
    // The action is read, not shown.
    expect(screen.getByText(', Download', { exact: false })).toHaveClass('xs-sr');
  });

  it('opens a file unless locked (then announced, not run)', () => {
    const onClick = vi.fn();
    const { rerender } = render(<AttachmentOpen action="Open" onClick={onClick}>invoice.pdf</AttachmentOpen>);
    fireEvent.click(screen.getByRole('button', { name: 'invoice.pdf, Open' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<AttachmentOpen action="Downloads are off" locked onClick={onClick}>invoice.pdf</AttachmentOpen>);
    const locked = screen.getByRole('button', { name: 'invoice.pdf, Downloads are off' });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(locked);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('draws tile buttons and chips (pill for the conversation layout)', () => {
    const { rerender } = render(<AttachmentTileButton>2 more</AttachmentTileButton>);
    expect(screen.getByRole('button', { name: '2 more' })).toHaveClass('xs-att');
    rerender(<AttachmentChipButton>invoice.pdf</AttachmentChipButton>);
    expect(screen.getByRole('button', { name: 'invoice.pdf' })).toHaveClass('xs-att-chip');
    expect(screen.getByRole('button', { name: 'invoice.pdf' })).not.toHaveClass('xs-att-chip-pill');
    rerender(<AttachmentChipButton pill>invoice.pdf</AttachmentChipButton>);
    expect(screen.getByRole('button', { name: 'invoice.pdf' })).toHaveClass('xs-att-chip', 'xs-att-chip-pill');
  });
});
