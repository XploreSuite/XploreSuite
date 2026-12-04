// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: office chrome (the Sheets strip of the mock, SheetsToolbar / DocToolbar, the
// toolbar's parts and states, FormulaBar, SheetTabs). Open dropdowns are drawn inline (MenuPanel).
"use client";
import * as React from "react";
import { Bold as IconBold, ChevronDown as IconChevron, Italic as IconItalic, Redo as IconRedo, Underline as IconUnderline, Undo as IconUndo } from "@/components/icons";
import {
  DocToolbar,
  FormulaBar,
  SheetGrid,
  SheetTabs,
  SheetTitle,
  SheetsToolbar,
  Toolbar,
  ToolbarAction,
  ToolbarGroup,
  ToolbarToggle,
  type DocCommand,
  type DocToolbarState,
  type SheetCell,
  type SheetsToolbarState,
} from "../../office-toolbar";
import { MenuPanel, MenuPanelItem } from "../../dropdown-menu";
import { XS_THEMES } from "../../theme/themes.generated";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const ic = { className: "xs-ic", "aria-hidden": true } as const;

/** The UI font of the theme scope this demo renders in (the mock's font dropdown shows it). */
function useScopeFont(ref: React.RefObject<HTMLElement | null>): string {
  const [font, setFont] = React.useState("Inter");
  // Every render: the gallery reads its URL after mount and re-themes the scope without remounting.
  React.useLayoutEffect(() => {
    const id = ref.current?.closest("[data-xs-theme]")?.getAttribute("data-xs-theme");
    const info = XS_THEMES.find((t) => t.id === id);
    if (info && info.fonts.ui !== font) setFont(info.fonts.ui);
  });
  return font;
}

const FONTS = ["Inter", "IBM Plex Sans", "Plus Jakarta Sans", "Albert Sans", "Source Sans 3", "Sora", "Noto Sans Malayalam"];

const n = (v: string): SheetCell => ({ value: v, numeric: true });
const ROWS: SheetCell[][] = [
  [{ value: "Item", head: true }, { value: "Qty (kg)", head: true, numeric: true }, { value: "Rate (₹)", head: true, numeric: true }, { value: "Amount (₹)", head: true, numeric: true }, { value: "Updated", head: true }],
  [{ value: "Green cardamom 8 mm" }, n("500"), n("2,180"), n("10,90,000"), n("03 Dec")],
  [{ value: "Black pepper 550 GL" }, n("200"), n("640"), n("1,28,000"), n("03 Dec")],
];

function SheetStripDemo() {
  const ref = React.useRef<HTMLDivElement>(null);
  const font = useScopeFont(ref);
  const [state, setState] = React.useState<SheetsToolbarState>({ bold: true, italic: false, underline: false, font, size: "11", align: "left" });
  React.useEffect(() => setState((s) => ({ ...s, font })), [font]);
  const [formula, setFormula] = React.useState("=B3*C3");
  const [sheets, setSheets] = React.useState([
    { id: "s1", name: "Prices" },
    { id: "s2", name: "Stock" },
    { id: "s3", name: "Suppliers" },
  ]);
  const [active, setActive] = React.useState("s1");
  return (
    <div ref={ref} className="xs-sheet" data-frame="" aria-label="Sheets toolbar sample" role="group">
      <SheetTitle title="Spice price tracker" />
      <SheetsToolbar
        state={state}
        fonts={FONTS.includes(font) ? FONTS : [font, ...FONTS]}
        overflow="wrap"
        onCommand={(c) => {
          if (c.type === "bold" || c.type === "italic" || c.type === "underline") setState((s) => ({ ...s, [c.type]: c.value }));
          if (c.type === "font" || c.type === "size" || c.type === "align") setState((s) => ({ ...s, [c.type]: c.value }));
        }}
      />
      <FormulaBar cellRef="D3" formula={formula} onFormulaChange={setFormula} onCellRefSubmit={() => true} />
      <SheetGrid aria-label="Spice price tracker, Prices" columns={["A", "B", "C", "D", "E"]} rows={ROWS} current={[2, 3]} />
      <SheetTabs
        sheets={sheets}
        activeId={active}
        onSelect={setActive}
        onAdd={() => setSheets((s) => [...s, { id: `s${s.length + 1}`, name: `Sheet ${s.length + 1}` }])}
        onRename={(id, name) => setSheets((s) => s.map((x) => (x.id === id ? { ...x, name } : x)))}
        onContextMenu={() => {}}
      />
    </div>
  );
}

function ToolbarPartsDemo() {
  const ref = React.useRef<HTMLDivElement>(null);
  const font = useScopeFont(ref);
  const [b, setB] = React.useState(true);
  const [i, setI] = React.useState(false);
  const [u, setU] = React.useState(false);
  return (
    <div ref={ref}>
      <Specimens>
        <Specimen label="Toolbar: group, separators, toggles (B on, I, U off), roving focus" wide>
          <Toolbar aria-label="Formatting (parts)">
            <ToolbarGroup>
              <ToolbarAction label="Undo" icon={<IconUndo {...ic} />} />
              <ToolbarAction label="Redo" icon={<IconRedo {...ic} />} disabled />
            </ToolbarGroup>
            <ToolbarGroup>
              <ToolbarToggle label="Bold" icon={<IconBold {...ic} />} pressed={b} onPressedChange={setB} />
              <ToolbarToggle label="Italic" icon={<IconItalic {...ic} />} pressed={i} onPressedChange={setI} />
              <ToolbarToggle label="Underline" icon={<IconUnderline {...ic} />} pressed={u} onPressedChange={setU} />
            </ToolbarGroup>
          </Toolbar>
        </Specimen>
        <Specimen label="Dropdown open (font family, the theme's UI font first)">
          <div className="xs-otb" role="toolbar" aria-label="Font (open)" style={{ paddingBlockEnd: 230, alignItems: "flex-start" }}>
            <span className="xs-dd-wrap">
              <button type="button" className="xs-dd" data-width="font" aria-expanded="true" aria-label={`Font: ${font}`}>
                <span>{font}</span>
                <IconChevron {...ic} />
              </button>
              <MenuPanel label="Font" style={{ minInlineSize: 200, whiteSpace: "nowrap" }}>
                {[font, ...FONTS.filter((f) => f !== font).slice(0, 4)].map((f, k) => (
                  <MenuPanelItem key={f} kind="radio" checked={k === 0} highlighted={k === 1} style={{ fontFamily: `'${f}'` }}>
                    {f}
                  </MenuPanelItem>
                ))}
              </MenuPanel>
            </span>
            <button type="button" className="xs-dd" data-width="size" aria-label="Font size: 11">
              <span>11</span>
              <IconChevron {...ic} />
            </button>
          </div>
        </Specimen>
        <Specimen label="Keyboard focus · disabled toolbar">
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Toolbar aria-label="Focus">
              <ToolbarGroup>
                <ToolbarToggle label="Bold" icon={<IconBold {...ic} />} pressed className="xs-gal-focus" />
                <ToolbarToggle label="Italic" icon={<IconItalic {...ic} />} pressed={false} />
              </ToolbarGroup>
            </Toolbar>
            <Toolbar aria-label="Read-only" disabled>
              <ToolbarGroup>
                <ToolbarAction label="Undo" icon={<IconUndo {...ic} />} />
                <ToolbarToggle label="Bold" icon={<IconBold {...ic} />} pressed />
              </ToolbarGroup>
            </Toolbar>
          </div>
        </Specimen>
      </Specimens>
    </div>
  );
}

function DocToolbarDemo() {
  const [state, setState] = React.useState<DocToolbarState>({ bold: false, italic: true, underline: false, list: "bullet", align: "left", style: "h2" });
  const apply = (c: DocCommand) => {
    if (c.type === "bold" || c.type === "italic" || c.type === "underline") setState((s) => ({ ...s, [c.type]: c.value }));
    else if (c.type === "list" || c.type === "align" || c.type === "style") setState((s) => ({ ...s, [c.type]: c.value }));
  };
  return (
    <Specimens>
      <Specimen label="Docs toolbar: undo/redo, style, B I U, lists, align, link, Insert ▾" wide>
        <DocToolbar state={state} onCommand={apply} canRedo={false} />
      </Specimen>
      <Specimen label="Narrow: groups collapse into More (420px)" wide>
        <div style={{ width: 420, maxWidth: "100%" }}>
          <DocToolbar state={state} onCommand={apply} overflow="menu" />
        </div>
      </Specimen>
      <Specimen label="The More menu, open">
        <MenuPanel label="More" style={{ width: 220 }}>
          <MenuPanelItem kind="checkbox" checked>
            Bulleted list
          </MenuPanelItem>
          <MenuPanelItem kind="checkbox" checked={false} highlighted>
            Numbered list
          </MenuPanelItem>
          <MenuPanelItem kind="checkbox" checked>
            Align left
          </MenuPanelItem>
          <MenuPanelItem>Insert link</MenuPanelItem>
        </MenuPanel>
      </Specimen>
    </Specimens>
  );
}

function FormulaBarDemo() {
  const [f, setF] = React.useState("=SUM(D2:D3)");
  return (
    <Specimens>
      <Specimen label="Editable" wide>
        <div className="xs-sheet">
          <FormulaBar cellRef="D4" formula={f} onFormulaChange={setF} onCellRefSubmit={() => true} />
        </div>
      </Specimen>
      <Specimen label="Read-only (a shared view)" wide>
        <div className="xs-sheet">
          <FormulaBar cellRef="B2:D9" formula="=VLOOKUP(A2,Suppliers!A:C,3,FALSE)" />
        </div>
      </Specimen>
      <Specimen label="Error" wide>
        <div className="xs-sheet">
          <FormulaBar cellRef="E3" formula="=SUMM(D2:D3)" onFormulaChange={() => {}} error="Unknown function SUMM" />
        </div>
      </Specimen>
    </Specimens>
  );
}

function SheetTabsDemo() {
  const many = ["Prices", "Stock", "Suppliers", "GST 2026-27", "Kochi godown", "Kumily auction", "Exports", "Payroll", "Notes"].map((name, k) => ({
    id: `t${k}`,
    name,
    colour: k === 3 ? "var(--xs-c-warn-fg)" : undefined,
  }));
  const [active, setActive] = React.useState("t1");
  return (
    <Specimens>
      <Specimen label="Add sheet · active tab · a tab colour · overflow scroll (narrow)" wide>
        <div className="xs-sheet" style={{ maxWidth: 520 }}>
          <SheetTabs sheets={many} activeId={active} onSelect={setActive} onAdd={() => {}} onRename={() => {}} onContextMenu={() => {}} />
        </div>
      </Specimen>
      <Specimen label="Renaming (double click, F2 or Enter)" wide>
        <div className="xs-sheet" style={{ maxWidth: 520 }}>
          <div className="xs-sheettabs">
            <div className="xs-sheettabs-scroll">
              {/* SheetTabs while renaming: a group of plain buttons around the field (no tab roles) */}
              <div role="group" aria-label="Sheets (renaming)" className="xs-sheettabs-list">
                <button type="button" tabIndex={-1} className="xs-sheettab">
                  <span>Prices</span>
                </button>
                <input className="xs-sheettab-input" aria-label="Sheet name" defaultValue="Stock, Kochi" />
                <button type="button" tabIndex={-1} className="xs-sheettab">
                  <span>Suppliers</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "sheet-strip", title: "Sheets strip", group: "Office chrome", description: "The mock's .sheet: title, toolbar (.tb), formula bar (.fx), grid (.grid) and the workbook's tabs.", variants: 5, Demo: SheetStripDemo, wide: true },
  { id: "office-toolbar", title: "Toolbar parts", group: "Office chrome", description: "role=toolbar with roving focus; toggles with aria-pressed; dropdowns (.dd); disabled; focus.", variants: 7, Demo: ToolbarPartsDemo },
  { id: "doc-toolbar", title: "DocToolbar", group: "Office chrome", description: "The Docs toolbar; groups collapse into a More menu when narrow.", variants: 3, Demo: DocToolbarDemo, wide: true },
  { id: "formula-bar", title: "FormulaBar", group: "Office chrome", description: "Cell reference box, italic fx, the formula in mono; editable, read-only, error.", variants: 3, Demo: FormulaBarDemo },
  { id: "sheet-tabs", title: "SheetTabs", group: "Office chrome", description: "A workbook's bottom tabs: add, active, colour, overflow scroll, rename in place.", variants: 5, Demo: SheetTabsDemo },
];
