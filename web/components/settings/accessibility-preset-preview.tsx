"use client";

import type { ReactNode } from 'react';
import { BellRinging, Ellipsis, Image as ImageIcon, Pause, Pointer, Volume2, VolumeOff, X } from '@/components/icons';
import {
  SketchBadge, SketchBar, SketchDot, SketchFrame, SketchIcon, SketchLink, SketchPanel, SketchRow, SketchSample, SketchTab,
} from '@/components/ui/sketch';
import type { AccessibilityPresetId } from '@/lib/accessibility-presets';

/*
 * A small drawing of the mail view on each preset card that shows what the
 * preset changes before it is applied, built from the library's Sketch parts
 * (px sizes, so the drawing keeps its proportions whatever text size the user
 * has set; theme colours). It is hidden from screen readers: the card's
 * description says the same in words.
 */

/** A message row: avatar, sender, and optionally the preview line. */
function Row({ preview = true, avatar = true, selected }: { preview?: boolean; avatar?: boolean; selected?: boolean }) {
  return (
    <SketchRow selected={selected} className="gap-1.5 px-1.5 py-[3px]">
      {avatar && <SketchDot />}
      <span className="flex flex-col gap-[3px] min-w-0 flex-1">
        <SketchBar width="60%" tone="strong" />
        {preview && <SketchBar width="90%" />}
      </span>
    </SketchRow>
  );
}

function ScreenReaderPreview() {
  // One column, no reading pane, and the focused row read out.
  return (
    <SketchFrame className="flex-col py-1">
      <Row selected />
      <Row />
      <Row />
      <Row />
      <SketchIcon size={14} tone="accent" className="absolute top-1 end-1"><Volume2 stroke={2.25} /></SketchIcon>
    </SketchFrame>
  );
}

function LowVisionPreview() {
  // Big, high-contrast text, a thick focus outline, an underlined link, a big pointer.
  return (
    <SketchFrame className="flex-col gap-1.5 p-1.5">
      <SketchSample kind="large">Aa</SketchSample>
      <SketchRow focus="thick" className="gap-1.5 px-1 py-1">
        <SketchDot size={10} />
        <SketchBar width={40} tone="strong" thick />
      </SketchRow>
      <SketchLink className="w-[44px]">
        <SketchBar width="100%" tone="accent" thick />
      </SketchLink>
      <SketchIcon size={24} tone="strong" filled className="absolute bottom-0.5 end-1"><Pointer stroke={2} /></SketchIcon>
    </SketchFrame>
  );
}

function DyslexiaPreview() {
  // A clearer font, more room between letters, words and lines, a narrower column.
  const lines = [[14, 9, 18, 10], [8, 16, 12], [12, 10, 15, 6], [16, 11]];
  return (
    <SketchFrame className="justify-center">
      <span className="flex flex-col gap-[6px] w-[64px] py-1.5">
        <SketchSample kind="dyslexia">Abc</SketchSample>
        {lines.map((words, i) => (
          <span key={i} className="flex gap-[4px]">
            {words.map((width, j) => <SketchBar key={j} width={width} />)}
          </span>
        ))}
      </span>
    </SketchFrame>
  );
}

function FocusPreview() {
  // A plain list: no pictures, no preview lines, a dot instead of a count.
  return (
    <SketchFrame>
      <SketchPanel edge="end" className="flex-col gap-[7px] w-[30px] p-1.5">
        <span className="flex items-center justify-between">
          <SketchBar width={13} tone="strong" />
          <SketchDot size={5} tone="accent" />
        </span>
        <SketchBar width={15} />
        <SketchBar width={11} />
      </SketchPanel>
      <span className="flex flex-col gap-[9px] flex-1 p-2">
        <SketchBar width="55%" tone="strong" />
        <SketchBar width="70%" />
        <SketchBar width="45%" />
        <SketchBar width="60%" />
      </span>
    </SketchFrame>
  );
}

function MotorPreview() {
  // Tall rows, an actions button on each, a thick outline on the focused one.
  return (
    <SketchFrame className="flex-col gap-[3px] p-[3px]">
      {[0, 1, 2].map((i) => (
        <SketchRow key={i} focus={i === 0 ? 'inset' : undefined} className="gap-1.5 h-[18px] px-1">
          <SketchDot size={9} />
          <SketchBar width={34} tone="strong" grow />
          <SketchPanel raised className="items-center justify-center w-[18px] h-[13px]">
            <SketchIcon size={12}><Ellipsis /></SketchIcon>
          </SketchPanel>
        </SketchRow>
      ))}
    </SketchFrame>
  );
}

function MotionPreview() {
  // A paused animated image on a solid panel, with no movement anywhere.
  return (
    <SketchFrame className="flex-col gap-1.5 p-1.5">
      <SketchPanel className="relative items-center justify-center h-[34px]">
        <SketchIcon size={20} tone="faint"><ImageIcon /></SketchIcon>
        <SketchBadge size={14} className="absolute bottom-[3px] end-[3px]"><Pause stroke={3} /></SketchBadge>
      </SketchPanel>
      <SketchBar width="80%" tone="strong" />
      <SketchBar width="60%" />
    </SketchFrame>
  );
}

function HearingPreview() {
  // The tab title lights up instead of a sound, and the notification stays until
  // closed. No ring around the frame: that reads as the card being selected.
  return (
    <SketchFrame className="flex-col">
      <SketchPanel edge="bottom" className="items-end justify-between h-[14px] ps-1.5 pe-1">
        <SketchTab className="w-[46px] h-[9px] px-1">
          <SketchBar width="100%" tone="lit" />
        </SketchTab>
        <SketchIcon size={12} className="self-center"><VolumeOff /></SketchIcon>
      </SketchPanel>
      <span className="flex flex-col gap-[5px] p-1.5">
        <SketchBar width="55%" tone="strong" />
        <SketchBar width="75%" />
      </span>
      <SketchPanel raised className="absolute bottom-1.5 inset-x-1.5 items-center gap-1 px-1 py-[3px]">
        <SketchIcon size={12} tone="accent"><BellRinging stroke={2.25} /></SketchIcon>
        <SketchBar width="100%" tone="strong" grow />
        <SketchIcon size={10}><X stroke={2.5} /></SketchIcon>
      </SketchPanel>
    </SketchFrame>
  );
}

const PREVIEWS: Record<AccessibilityPresetId, () => ReactNode> = {
  'screen-reader': ScreenReaderPreview,
  'low-vision': LowVisionPreview,
  dyslexia: DyslexiaPreview,
  focus: FocusPreview,
  motor: MotorPreview,
  motion: MotionPreview,
  hearing: HearingPreview,
};

export function AccessibilityPresetPreview({ id }: { id: AccessibilityPresetId }) {
  const Preview = PREVIEWS[id];
  return (
    <span aria-hidden="true" data-testid={`preset-preview-${id}`} className="block pointer-events-none select-none">
      <Preview />
    </span>
  );
}
