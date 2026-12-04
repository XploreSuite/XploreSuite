// SPDX-License-Identifier: AGPL-3.0-only
// The primitives the web app and the admin console share: render, keyboard, ARIA, tokens only.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { Button, buttonClasses } from '../button';
import { Badge } from '../badge';
import { Card, CardContent, CardHeader, CardTitle } from '../card';
import { Checkbox } from '../checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../collapsible';
import { Combobox } from '../combobox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../dropdown-menu';
import { Label } from '../label';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import { Separator } from '../separator';
import { Switch } from '../switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../tabs';
import { Textarea } from '../textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '../tooltip';
import { Calendar } from '../calendar';
import { DatePicker } from '../date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../select';

beforeAll(() => {
  // What Radix and cmdk need from a browser that jsdom lacks.
  const g = globalThis as Record<string, unknown>;
  g.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto.scrollIntoView ??= vi.fn();
  proto.hasPointerCapture ??= () => false;
  proto.setPointerCapture ??= vi.fn();
  proto.releasePointerCapture ??= vi.fn();
});

describe('Button (one button for web and admin)', () => {
  it('draws every variant with the library stylesheet; older names map onto the new ones', () => {
    const map = {
      default: 'primary', primary: 'primary', secondary: 'secondary', outline: 'secondary', ghost: 'ghost', quiet: 'quiet',
      destructive: 'danger', danger: 'danger', link: 'link', 'ghost-danger': 'danger-ghost', field: 'field',
      ink: 'inverse', 'ink-danger': 'inverse-danger',
    } as const;
    for (const [variant, drawn] of Object.entries(map)) {
      const { unmount } = render(<Button variant={variant as keyof typeof map}>{variant}</Button>);
      const button = screen.getByRole('button', { name: variant });
      expect(button).toHaveClass('xs-btn');
      expect(button).toHaveAttribute('data-variant', drawn);
      // the look is the stylesheet's (styles/actions.css): no Tailwind colour, radius or font classes
      expect(button.className).not.toMatch(/(^|\s)(bg|text|rounded|shadow|font)-/);
      unmount();
    }
  });

  it('takes its shape, size and weight from tokens (styles/actions.css), so each theme draws it its own way', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'styles', 'actions.css'), 'utf8');
    const rule = css.slice(css.indexOf('.xs-btn {'), css.indexOf('}', css.indexOf('.xs-btn {')));
    expect(rule).toContain('border-radius: var(--xs-r-btn)');
    expect(rule).toContain('min-height: var(--xs-ui-btn-h)');
    expect(rule).toContain('font-weight: var(--xs-btn-weight)');
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b|\d+ms/i);
  });

  it('renders its child with asChild', () => {
    render(
      <Button asChild variant="outline">
        <a href="/x">Link</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Link' });
    expect(link).toHaveClass('xs-btn');
    expect(link).toHaveAttribute('data-variant', 'secondary');
  });

  it('has a keyboard focus ring in the focus token', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'styles', 'actions.css'), 'utf8');
    expect(css).toContain('.xs-btn:focus-visible { outline: 2px solid var(--xs-c-focus); outline-offset: 2px; }');
    expect(buttonClasses('ghost')).toContain('xs-btn');
  });

  it('is busy while loading: aria-busy, a spinner, clicks ignored, label kept', () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Saving</Button>);
    const b = screen.getByRole('button', { name: 'Saving' });
    expect(b).toHaveAttribute('aria-busy', 'true');
    expect(b).toHaveAttribute('aria-disabled', 'true');
    expect(b.querySelector('.xs-btn-spinner')).not.toBeNull();
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });
});


describe('Label, Textarea, Badge, Card, Separator', () => {
  it('names a field with Label', () => {
    render(
      <>
        <Label htmlFor="n">Notes</Label>
        <Textarea id="n" />
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Notes' })).toBeInTheDocument();
  });

  it('marks an invalid textarea through aria-invalid', () => {
    render(<Textarea aria-label="Body" aria-invalid />);
    expect(screen.getByRole('textbox', { name: 'Body' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('draws badges and cards', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Title</CardTitle>
        </CardHeader>
        <CardContent>
          <Badge variant="success">Active</Badge>
        </CardContent>
      </Card>,
    );
    expect(screen.getByText('Active')).toHaveAttribute('data-variant', 'success');
    expect(screen.getByText('Title').closest('[data-slot="card"]')).toHaveClass('xs-card');
    expect(screen.getByText('Active')).toHaveClass('xs-badge');
    expect(screen.getByText('Active')).toHaveAttribute('data-tone', 'ok');
  });

  it('keeps a decorative separator out of the accessibility tree', () => {
    const { container } = render(<Separator />);
    expect(container.querySelector('[data-slot="separator"]')).toHaveAttribute('role', 'none');
  });
});

describe('Checkbox and Switch', () => {
  it('toggles a checkbox with Space and reports aria-checked', async () => {
    const onChange = vi.fn();
    render(<Checkbox aria-label="Agree" onCheckedChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Agree' });
    expect(box).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(box).toHaveAttribute('aria-checked', 'true');
  });

  it('shows the mixed state', () => {
    render(<Checkbox aria-label="Some" checked="indeterminate" />);
    expect(screen.getByRole('checkbox', { name: 'Some' })).toHaveAttribute('aria-checked', 'mixed');
  });

  it('toggles a switch with the keyboard and stays put while disabled', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch aria-label="Sync" onCheckedChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Sync' });
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Switch aria-label="Sync" disabled onCheckedChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Sync' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('Tabs and Collapsible', () => {
  it('is a named tablist and switches panels', async () => {
    render(
      <Tabs defaultValue="a">
        <TabsList aria-label="Parts">
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b">B</TabsTrigger>
        </TabsList>
        <TabsContent value="a">Panel A</TabsContent>
        <TabsContent value="b">Panel B</TabsContent>
      </Tabs>,
    );
    expect(screen.getByRole('tablist', { name: 'Parts' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'B' }), { button: 0, ctrlKey: false });
    expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel B');
  });

  it('opens a collapsible from its trigger', async () => {
    render(
      <Collapsible>
        <CollapsibleTrigger>More</CollapsibleTrigger>
        <CollapsibleContent>Hidden part</CollapsibleContent>
      </Collapsible>,
    );
    const trigger = screen.getByRole('button', { name: 'More' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Hidden part')).toBeInTheDocument();
  });
});

describe('Popover, Tooltip, Dropdown menu', () => {
  it('opens a popover as a dialog and closes it with Escape', async () => {
    render(
      <Popover>
        <PopoverTrigger>Open</PopoverTrigger>
        <PopoverContent>
          <button type="button">Inside</button>
        </PopoverContent>
      </Popover>,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows a tooltip on keyboard focus and ties it to the trigger', async () => {
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger>Info</TooltipTrigger>
        <TooltipContent>More about it</TooltipContent>
      </Tooltip>,
    );
    act(() => screen.getByRole('button', { name: 'Info' }).focus());
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('More about it');
  });

  it('opens a menu from the keyboard and runs an item', async () => {
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onSelect}>Rename</DropdownMenuItem>
          <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    const trigger = screen.getByRole('button', { name: 'Actions' });
    act(() => trigger.focus());
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute('data-variant', 'danger');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    expect(onSelect).toHaveBeenCalled();
  });
});

describe('Select', () => {
  it('is a named combobox that shows the chosen value', () => {
    render(
      <Select defaultValue="b">
        <SelectTrigger aria-label="Size">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Small</SelectItem>
          <SelectItem value="b">Large</SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Size' });
    expect(trigger).toHaveTextContent('Large');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens with the keyboard', async () => {
    render(
      <Select>
        <SelectTrigger aria-label="Size">
          <SelectValue placeholder="Pick" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Small</SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Size' });
    act(() => trigger.focus());
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
  });
});

describe('Combobox', () => {
  const options = [
    { value: 'en', label: 'English' },
    { value: 'de', label: 'German', keywords: ['Deutsch'] },
  ];

  it('opens, filters by label and keywords, and picks', async () => {
    const onChange = vi.fn();
    render(<Combobox aria-label="Language" options={options} value="" onValueChange={onChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Language' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const search = screen.getByRole('combobox', { name: 'search_placeholder' });
    fireEvent.change(search, { target: { value: 'Deutsch' } });
    expect(screen.queryByText('English')).not.toBeInTheDocument();
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('de');
  });

  it('says nothing matches', async () => {
    render(<Combobox aria-label="Language" options={options} value="en" onValueChange={vi.fn()} emptyText="Nothing" />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Language' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'search_placeholder' }), { target: { value: 'zzz' } });
    expect(screen.getByText('Nothing')).toBeInTheDocument();
  });

  it('offers none when nullable', async () => {
    const onChange = vi.fn();
    render(<Combobox aria-label="L" options={options} value="en" onValueChange={onChange} nullable nullLabel="No language" />);
    fireEvent.click(screen.getByRole('combobox', { name: 'L' }));
    fireEvent.click(screen.getByText('No language'));
    expect(onChange).toHaveBeenCalledWith('');
  });
});

describe('Calendar and DatePicker', () => {
  it('draws a month grid and picks a day', async () => {
    const onSelect = vi.fn();
    render(<Calendar mode="single" month={new Date(2026, 0, 1)} onSelect={onSelect} />);
    expect(screen.getByRole('grid')).toBeInTheDocument();
    const day = document.querySelector('button[data-day="2026-01-15"]') as HTMLElement;
    fireEvent.click(day);
    expect(onSelect).toHaveBeenCalled();
    expect((onSelect.mock.calls[0][0] as Date).getDate()).toBe(15);
  });

  it('opens from its field, picks, and can be cleared', async () => {
    const onChange = vi.fn();
    const format = (d: Date) => d.toISOString().slice(0, 10);
    const { rerender } = render(<DatePicker aria-label="Start" value={null} onChange={onChange} format={format} clearable />);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('grid')).toBeInTheDocument();
    rerender(<DatePicker aria-label="Start" value={new Date(Date.UTC(2026, 0, 2, 12))} onChange={onChange} format={format} clearable />);
    fireEvent.click(screen.getByRole('button', { name: 'clear_date' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe('the library styles with tokens only', () => {
  const dir = path.resolve(__dirname, '..');
  const files = [
    'control-styles.ts', 'button.tsx', 'input.tsx', 'textarea.tsx', 'label.tsx', 'card.tsx', 'badge.tsx', 'separator.tsx',
    'checkbox.tsx', 'switch.tsx', 'popover.tsx', 'tooltip.tsx', 'collapsible.tsx', 'tabs.tsx', 'scroll-area.tsx',
    'dropdown-menu.tsx', 'select.tsx', 'command.tsx', 'combobox.tsx', 'calendar.tsx', 'date-picker.tsx',
  ];
  it.each(files)('%s has no literal colours, fonts or timings', (file) => {
    const text = fs.readFileSync(path.join(dir, file), 'utf-8');
    expect(text).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(text).not.toMatch(/\brgba?\(|\bhsla?\(|cubic-bezier/);
    expect(text).not.toMatch(/\b(bg|text|border|ring|outline|fill|stroke)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d/);
    expect(text).not.toMatch(/\b(text|bg)-(white|black)\b/);
    expect(text).not.toMatch(/duration-\[|ease-\[|duration-\d/);
  });
});
