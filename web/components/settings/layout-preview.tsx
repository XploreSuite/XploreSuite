"use client";

import { useState, type FocusEvent, type PointerEvent } from 'react';
import { Calendar, Folder, Mail, Menu, MoreVertical, Square, Users } from '@/components/icons';
import { Card } from '@/components/ui/card';
import { SketchBar, SketchButton, SketchDot, SketchFrame, SketchIcon, SketchPanel, SketchRow } from '@/components/ui/sketch';
import { Text } from '@/components/ui/text';
import type { InterfaceLayout, MailLayout } from '@/stores/settings-store';

/*
 * The small drawn screens under the Layout section's choices: Interface
 * layout and Mail layout share one drawing, so each shows the other's
 * current choice around its own. Bars and dots (ui/sketch), not
 * screenshots, with the same sample rows in both.
 */

// Sender and subject widths (px) of the sample rows; the second is the open one.
const ROWS = [
  { sender: 22, subject: 46, selected: false },
  { sender: 18, subject: 36, selected: true },
  { sender: 26, subject: 40, selected: false },
];

const ROWS_FULL_WIDTH = [
  ...ROWS,
  { sender: 14, subject: 30, selected: false },
  { sender: 30, subject: 52, selected: false },
];

/**
 * Which option a preview draws: the one under the pointer, else the one with
 * keyboard focus, else the selected one. Spread `handlers` on an element
 * around the option buttons; each button carries `data-option-value`.
 */
export function useOptionPreview<T extends string>(selected: T) {
  const [hovered, setHovered] = useState<T | null>(null);
  const [focused, setFocused] = useState<T | null>(null);
  const optionOf = (target: EventTarget | null): T | null => {
    if (!(target instanceof Element)) return null;
    const value = target.closest<HTMLElement>('[data-option-value]')?.dataset.optionValue;
    return (value as T | undefined) ?? null;
  };
  return {
    shown: hovered ?? focused ?? selected,
    handlers: {
      onPointerOver: (e: PointerEvent) => setHovered(optionOf(e.target)),
      onPointerLeave: () => setHovered(null),
      onFocus: (e: FocusEvent) => setFocused(optionOf(e.target)),
      onBlur: () => setFocused(null),
    },
  };
}

type Row = (typeof ROWS)[number];

function ListRow({ sender, subject, selected, inline }: Row & { inline: boolean }) {
  return (
    <SketchRow rule selected={selected} className={inline ? 'gap-1.5 px-2 py-[5px]' : 'flex-col items-start gap-[3px] px-2 py-[6px]'}>
      <SketchBar width={sender} tone="strong" />
      <SketchBar width={subject} />
    </SketchRow>
  );
}

/** The open message: a subject bar over a few lines of text. */
function Reader({ short }: { short?: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-[5px] px-3 py-2" data-part="reader">
      <SketchBar width={40} tone="strong" thick className="mb-[3px]" />
      <SketchBar width="100%" />
      <SketchBar width="83%" />
      {!short && <SketchBar width="66%" />}
    </span>
  );
}

/** The default layout's list header: select box, search field, menu. */
function ListHeader() {
  return (
    <SketchRow rule className="h-5 gap-1 px-1.5" data-part="search">
      <SketchIcon size={7}><Square /></SketchIcon>
      <SketchPanel pill ground="page" className="h-3 flex-1" />
      <SketchIcon size={8}><MoreVertical /></SketchIcon>
    </SketchRow>
  );
}

/** Folder rows: the first is the open one. */
function Folders({ pill }: { pill: boolean }) {
  return (
    <span className="mt-1.5 flex flex-col gap-1">
      {[32, 24, 28, 20].map((width, i) => (
        <SketchRow key={width} selected={i === 0} pill={i === 0 && pill ? 'end' : undefined} className="h-2.5 gap-1 px-1">
          <SketchDot size={4} />
          <SketchBar width={width} />
        </SketchRow>
      ))}
    </span>
  );
}

/** The mail view inside the shell, as each mail layout draws it. */
function MailArea({ mail, header }: { mail: MailLayout; header: boolean }) {
  if (mail === 'split') {
    return (
      <>
        <SketchPanel edge="end" ground="page" className="w-24 flex-shrink-0 flex-col" data-part="list">
          {header && <ListHeader />}
          {ROWS.map((row, i) => <ListRow key={i} {...row} inline={false} />)}
        </SketchPanel>
        <Reader />
      </>
    );
  }
  if (mail === 'horizontal') {
    return (
      <span className="flex min-w-0 flex-1 flex-col" data-part="list">
        {header && <ListHeader />}
        <span className="flex flex-col">
          {ROWS.slice(0, 2).map((row, i) => <ListRow key={i} {...row} inline />)}
          <SketchRow rule />
        </span>
        <Reader short />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-1 flex-col" data-part="list">
      {header && <ListHeader />}
      {ROWS_FULL_WIDTH.map((row, i) => <ListRow key={i} {...row} inline />)}
    </span>
  );
}

/**
 * A small drawing of the mail screen.
 * - default: the app rail (Mail, Calendar, Contacts, Files), the folder
 *   sidebar with Compose, and the search field heading the list column.
 * - mountain-view: one search bar across the top, the folders with a
 *   Compose pill on the canvas, the list on a card, the side panel's apps.
 */
export function LayoutMock({ shell, mail }: { shell: InterfaceLayout; mail: MailLayout }) {
  if (shell === 'mountain-view') {
    return (
      <SketchFrame wide ground="sunken" className="flex-col" data-shell="mountain-view" data-mail={mail}>
        <span className="flex h-6 flex-shrink-0 items-center gap-1.5 px-1.5" data-part="search">
          <SketchIcon size={8} tone="strong"><Menu /></SketchIcon>
          <SketchBar width={28} tone="strong" thick />
          <SketchPanel pill ground="page" className="h-3.5 w-1/2" />
          <span className="flex-1" />
          <SketchDot size={6} />
          <SketchDot size={6} />
          <SketchDot size={10} tone="accent" />
        </span>
        <span className="flex min-h-0 flex-1">
          <span className="flex w-16 flex-shrink-0 flex-col pe-1" data-part="folders">
            <SketchButton tone="soft" className="ms-1 h-3.5 w-10" />
            <Folders pill />
          </span>
          <SketchPanel ground="page" className="min-h-0 flex-1 flex-col overflow-hidden" >
            <SketchRow rule className="h-4 flex-shrink-0 gap-1.5 px-2">
              <SketchIcon size={7}><Square /></SketchIcon>
              <SketchDot size={6} />
            </SketchRow>
            <span className="flex min-h-0 flex-1">
              <MailArea mail={mail} header={false} />
            </span>
          </SketchPanel>
          <span className="flex w-4 flex-shrink-0 flex-col items-center gap-1.5 pt-2" data-part="apps">
            <SketchIcon size={7}><Calendar /></SketchIcon>
            <SketchIcon size={7}><Users /></SketchIcon>
            <SketchIcon size={7}><Folder /></SketchIcon>
          </span>
        </span>
      </SketchFrame>
    );
  }
  return (
    <SketchFrame wide data-shell="default" data-mail={mail}>
      <SketchPanel edge="end" className="w-5 flex-shrink-0 flex-col items-center gap-1.5 pt-2" data-part="apps">
        <SketchIcon size={8} tone="accent"><Mail /></SketchIcon>
        <SketchIcon size={8}><Calendar /></SketchIcon>
        <SketchIcon size={8}><Users /></SketchIcon>
        <SketchIcon size={8}><Folder /></SketchIcon>
      </SketchPanel>
      <SketchPanel edge="end" className="w-16 flex-shrink-0 flex-col p-1" data-part="folders">
        <SketchButton className="h-3" />
        <Folders pill={false} />
      </SketchPanel>
      <MailArea mail={mail} header />
    </SketchFrame>
  );
}

/**
 * The card under a layout choice: the shown option's name, one line on what
 * it does, and the drawing. Screen readers hear only the selected option's
 * name, when it changes; hovering to compare doesn't talk over them.
 */
export function LayoutPreview({
  testId,
  option,
  title,
  description,
  selectedTitle,
  shell,
  mail,
}: {
  testId: string;
  /** The option drawn: see useOptionPreview. */
  option: string;
  title: string;
  description: string;
  selectedTitle: string;
  shell: InterfaceLayout;
  mail: MailLayout;
}) {
  return (
    <>
      <Card className="mt-3 gap-1 p-3" data-testid={testId} data-option={option} aria-hidden="true">
        <Text as="div" size="sm" weight="medium">{title}</Text>
        <Text as="div" size="xs" tone="muted">{description}</Text>
        <div className="mt-2">
          <LayoutMock shell={shell} mail={mail} />
        </div>
      </Card>
      <p className="xs-sr" aria-live="polite" data-testid={`${testId}-status`}>{selectedTitle}</p>
    </>
  );
}
