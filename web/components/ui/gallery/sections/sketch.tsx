// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: sketches (sketch.tsx, styles/sketch.css): tiny drawings that show what a setting does,
// built from bars, dots, rows, panels and icons in the theme's colours (settings lane S3).
"use client";

import * as React from "react";
import { BellRinging, Pause, Pointer, Volume2, X, Image as ImageIcon } from "@/components/icons";
import {
  SketchBadge, SketchBar, SketchDot, SketchFrame, SketchIcon, SketchLink, SketchPanel, SketchRow, SketchSample, SketchTab,
} from "../../sketch";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

function Row({ selected }: { selected?: boolean }) {
  return (
    <SketchRow selected={selected} className="gap-1.5 px-1.5 py-[3px]">
      <SketchDot />
      <span className="flex flex-col gap-[3px] min-w-0 flex-1"><SketchBar width="60%" tone="strong" /><SketchBar width="90%" /></span>
    </SketchRow>
  );
}

function SketchDemo() {
  return (
    <Specimens>
      <Specimen label="Rows, the selected one filled, an icon in the accent">
        <span aria-hidden="true">
          <SketchFrame className="flex-col py-1">
            <Row selected /><Row /><Row />
            <SketchIcon size={14} tone="accent" className="absolute top-1 end-1"><Volume2 /></SketchIcon>
          </SketchFrame>
        </span>
      </Specimen>
      <Specimen label="Large sample, thick focus outline, underlined link, pointer">
        <span aria-hidden="true">
          <SketchFrame className="flex-col gap-1.5 p-1.5">
            <SketchSample kind="large">Aa</SketchSample>
            <SketchRow focus="thick" className="gap-1.5 px-1 py-1"><SketchDot size={10} /><SketchBar width={40} tone="strong" thick /></SketchRow>
            <SketchLink className="w-[44px]"><SketchBar width="100%" tone="accent" thick /></SketchLink>
            <SketchIcon size={24} tone="strong" filled className="absolute bottom-0.5 end-1"><Pointer /></SketchIcon>
          </SketchFrame>
        </span>
      </Specimen>
      <Specimen label="Dyslexia sample (the preset's font and spacing)">
        <span aria-hidden="true">
          <SketchFrame className="justify-center items-center"><SketchSample kind="dyslexia">Abc</SketchSample></SketchFrame>
        </span>
      </Specimen>
      <Specimen label="Panel with a paused picture, side column, lit tab, toast">
        <span aria-hidden="true" className="flex gap-2">
          <SketchFrame className="flex-col gap-1.5 p-1.5">
            <SketchPanel className="relative items-center justify-center h-[34px]">
              <SketchIcon size={20} tone="faint"><ImageIcon /></SketchIcon>
              <SketchBadge size={14} className="absolute bottom-[3px] end-[3px]"><Pause /></SketchBadge>
            </SketchPanel>
            <SketchBar width="80%" tone="strong" />
          </SketchFrame>
          <SketchFrame className="flex-col">
            <SketchPanel edge="bottom" className="items-end h-[14px] ps-1.5"><SketchTab className="w-[46px] h-[9px] px-1"><SketchBar width="100%" tone="accent-solid" /></SketchTab></SketchPanel>
            <SketchPanel raised className="absolute bottom-1.5 inset-x-1.5 items-center gap-1 px-1 py-[3px]">
              <SketchIcon size={12} tone="accent"><BellRinging /></SketchIcon><SketchBar width="100%" tone="strong" grow /><SketchIcon size={10}><X /></SketchIcon>
            </SketchPanel>
          </SketchFrame>
          <SketchFrame>
            <SketchPanel edge="end" className="flex-col gap-[7px] w-[30px] p-1.5"><SketchBar width={13} tone="strong" /><SketchDot size={5} tone="accent" /></SketchPanel>
            <SketchRow focus="inset" className="h-[18px] flex-1 m-1 px-1"><SketchBar width={34} tone="strong" grow /></SketchRow>
          </SketchFrame>
        </span>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "sketch", title: "Sketch", group: "Data", description: "Tiny drawings of the app that show what a setting does (accessibility presets, layouts): px sizes, theme colours, hidden from screen readers.", variants: 6, Demo: SketchDemo },
];
