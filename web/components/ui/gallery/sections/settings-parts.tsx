// SPDX-License-Identifier: AGPL-3.0-only
//
// Gallery: parts of the settings pages (settings lane S2): SwatchPicker (a tag's colour out of the
// palette, rows of shades) and ColorWell (the browser's colour dialog) for a colour of one's own.
"use client";

import * as React from "react";
import { ColorWell, SwatchPicker, type SwatchOption } from "../../swatch-picker";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const HUES = ["#e5484d", "#f76b15", "#ffc53d", "#30a46c", "#12a594", "#0090ff", "#3e63dd", "#8e4ec6", "#d6409f"];
const ROWS: SwatchOption[][] = [
  HUES.map((color, i) => ({ value: `h${i}`, label: `Hue ${i + 1}`, color })),
  HUES.map((color, i) => ({ value: `d${i}`, label: `Hue ${i + 1}, darker`, color: `color-mix(in srgb, ${color} 70%, black)` })),
];

function SwatchPickerDemo() {
  const [value, setValue] = React.useState("h5");
  const [custom, setCustom] = React.useState("#1a73e8");
  return (
    <Specimens>
      <Specimen label="SwatchPicker: two rows of shades, the chosen one ringed; arrows move and choose">
        <Pane>
          <SwatchPicker label="Colour" rows={ROWS} value={value} onChange={setValue} />
          <Text as="p" size="xs" tone="muted">Chosen: {value}</Text>
        </Pane>
      </Specimen>
      <Specimen label="SwatchPicker with a colour of one's own: none ringed; ColorWell under the rows">
        <Pane>
          <SwatchPicker label="Colour" rows={ROWS} value={custom} onChange={setCustom}>
            <div className="flex items-center gap-2">
              <Text size="xs" tone="muted">Custom</Text>
              <ColorWell aria-label="Pick a colour" value={custom.startsWith("#") ? custom : "#000000"} onChange={(e) => setCustom(e.target.value)} />
            </div>
          </SwatchPicker>
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "swatch-picker", title: "Swatch picker", group: "Inputs", description: "One colour out of a palette (a tag's colour): a radio group of round swatches in rows, and a ColorWell for a colour of one's own.", variants: 2, Demo: SwatchPickerDemo },
];
