// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: sketches (sketch.tsx, styles/sketch.css): tiny drawings that show what a setting does,
// built from bars, dots, rows, panels and icons in the theme's colours (settings lane S3).
"use client";

import * as React from "react";
import { BellRinging, Calendar, Mail, Menu, Pause, Pointer, Volume2, X, Image as ImageIcon } from "@/components/icons";
import {
  SketchBadge, SketchBar, SketchButton, SketchDot, SketchFrame, SketchIcon, SketchLink, SketchPanel, SketchRow, SketchSample, SketchTab,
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
            <SketchPanel edge="bottom" className="items-end h-[14px] ps-1.5"><SketchTab className="w-[46px] h-[9px] px-1"><SketchBar width="100%" tone="lit" /></SketchTab></SketchPanel>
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
      <Specimen label="Wide frame: a whole screen (rail, sidebar with Compose, ruled list, pill search)" wide>
        <span aria-hidden="true" className="block max-w-[360px]">
          <SketchFrame wide>
            <SketchPanel edge="end" className="w-5 flex-col items-center gap-1.5 pt-2">
              <SketchIcon size={8} tone="accent"><Mail /></SketchIcon><SketchIcon size={8}><Calendar /></SketchIcon>
            </SketchPanel>
            <SketchPanel edge="end" className="w-16 flex-col gap-1 p-1">
              <SketchButton className="h-3" />
              <SketchRow selected className="h-2.5 gap-1 px-1"><SketchDot size={4} /><SketchBar width={30} /></SketchRow>
              <SketchRow className="h-2.5 gap-1 px-1"><SketchDot size={4} /><SketchBar width={22} /></SketchRow>
            </SketchPanel>
            <span className="flex min-w-0 flex-1 flex-col">
              <SketchRow rule className="h-5 px-1.5"><SketchPanel pill ground="page" className="h-3 flex-1" /></SketchRow>
              <SketchRow rule className="gap-1.5 px-2 py-[5px]"><SketchBar width={22} tone="strong" /><SketchBar width={46} /></SketchRow>
              <SketchRow rule selected className="gap-1.5 px-2 py-[5px]"><SketchBar width={18} tone="strong" /><SketchBar width={36} /></SketchRow>
              <SketchRow rule className="gap-1.5 px-2 py-[5px]"><SketchBar width={26} tone="strong" /><SketchBar width={40} /></SketchRow>
            </span>
          </SketchFrame>
        </span>
      </Specimen>
      <Specimen label="Sunken ground: a card on a canvas, soft Compose, pill-end open folder" wide>
        <span aria-hidden="true" className="block max-w-[360px]">
          <SketchFrame wide ground="sunken" className="flex-col">
            <span className="flex h-6 items-center gap-1.5 px-1.5">
              <SketchIcon size={8} tone="strong"><Menu /></SketchIcon>
              <SketchPanel pill ground="page" className="h-3.5 w-1/2" />
            </span>
            <span className="flex min-h-0 flex-1">
              <span className="flex w-16 flex-col gap-1 pe-1">
                <SketchButton tone="soft" className="ms-1 h-3.5 w-10" />
                <SketchRow selected pill="end" className="h-2.5 gap-1 px-1"><SketchDot size={4} /><SketchBar width={30} /></SketchRow>
              </span>
              <SketchPanel ground="page" className="flex-1 flex-col">
                <SketchRow rule className="gap-1.5 px-2 py-[5px]"><SketchBar width={22} tone="strong" /><SketchBar width={46} /></SketchRow>
                <SketchRow rule className="gap-1.5 px-2 py-[5px]"><SketchBar width={18} tone="strong" /><SketchBar width={36} /></SketchRow>
              </SketchPanel>
            </span>
          </SketchFrame>
        </span>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "sketch", title: "Sketch", group: "Data", description: "Tiny drawings of the app that show what a setting does (accessibility presets, layouts): px sizes, theme colours, hidden from screen readers.", variants: 8, Demo: SketchDemo },
];
