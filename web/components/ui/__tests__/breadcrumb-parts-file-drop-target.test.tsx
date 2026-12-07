import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BreadcrumbButton, BreadcrumbMoreButton, BreadcrumbSeparator } from '../breadcrumb';
import { FileDropTarget } from '../file-drop';

describe('Breadcrumb parts for a composed trail', () => {
  it('draws a crumb as a library button that marks the level on screen and a drop target', () => {
    const onClick = vi.fn();
    render(
      <ol>
        <li><BreadcrumbButton onClick={onClick}>Documents</BreadcrumbButton></li>
        <li><BreadcrumbSeparator /><BreadcrumbButton current drop="ok">Reports</BreadcrumbButton></li>
      </ol>,
    );
    const parent = screen.getByRole('button', { name: 'Documents' });
    expect(parent).toHaveClass('xs-crumb-link');
    expect(parent).toHaveAttribute('type', 'button');
    expect(parent).not.toHaveAttribute('aria-current');
    expect(parent).not.toHaveAttribute('data-drop');
    fireEvent.click(parent);
    expect(onClick).toHaveBeenCalledOnce();

    const here = screen.getByRole('button', { name: 'Reports' });
    expect(here).toHaveAttribute('aria-current', 'page');
    expect(here).toHaveAttribute('data-drop', 'ok');
    // The label sits in a span, which the library cuts with an ellipsis.
    expect(here.querySelector('span')).toHaveTextContent('Reports');
    expect(document.querySelector('.xs-crumb-sep')).toHaveAttribute('aria-hidden', 'true');
  });

  it('names the "…" button by its aria-label and hides its icon', () => {
    render(<BreadcrumbMoreButton aria-label="Show path" aria-haspopup="menu" />);
    const more = screen.getByRole('button', { name: 'Show path' });
    expect(more).toHaveClass('xs-crumb-more');
    expect(more.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('FileDropTarget', () => {
  it('is a region during a drag, filled while files are over it', () => {
    render(<FileDropTarget role="group" aria-label="Upload" dragging><strong>Upload</strong></FileDropTarget>);
    const zone = screen.getByRole('group', { name: 'Upload' });
    expect(zone.tagName).toBe('DIV');
    expect(zone).toHaveClass('xs-filedrop');
    expect(zone).toHaveAttribute('data-dragging', '');
    expect(zone).not.toHaveAttribute('data-disabled');
  });

  it('is a button for a choice, and says when it is unavailable', () => {
    render(<FileDropTarget as="button" disabled><strong>Import</strong></FileDropTarget>);
    const choice = screen.getByRole('button', { name: 'Import' });
    expect(choice).toHaveAttribute('type', 'button');
    expect(choice).toHaveAttribute('aria-disabled', 'true');
    expect(choice).toHaveAttribute('data-disabled', '');
    expect(choice).not.toHaveAttribute('data-dragging');
  });
});
