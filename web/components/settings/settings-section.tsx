'use client';

import { ReactNode, createContext, useContext, useEffect, useId, useState, useCallback, useMemo, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { OrgLockedNote } from './org-locked-note';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { NativeSelect } from '@/components/ui/native-select';
import { TermInfo, type GlossaryId } from '@/components/ui/term';
import { Text } from '@/components/ui/text';
import { useSettingsStore } from '@/stores/settings-store';
import { scrollBehavior } from '@/lib/reduced-motion';

/**
 * The Advanced switch. Rows and sections marked `advanced` render nothing
 * while it is off, but report themselves so the page can say how many it
 * hid. The provider wraps one settings page; without one (tests, plugin
 * previews) advanced rows simply show.
 *
 * A search result or link to one advanced row shows that row alone, once,
 * without turning the switch on (settings-p3-7): the page asks with a
 * `settings-reveal` event that says `advanced`. For a moment every advanced
 * block draws ("probe"), the target is looked up, and then only the blocks
 * it sits in stay (their `data-advanced-id`). Leaving the page forgets it:
 * the provider is mounted once per page.
 */
interface AdvancedSettingsContextValue {
  show: boolean;
  register: (id: string, hidden: boolean) => void;
  /** Advanced blocks shown as a one-off; "probe" while the target is looked for. */
  revealed: ReadonlySet<string> | 'probe' | null;
}
const AdvancedSettingsContext = createContext<AdvancedSettingsContextValue | null>(null);

/** What a page asks to see: a row by its search label, or a section by its id. */
export interface SettingsRevealRequest {
  label?: string;
  section?: string;
  /** The target is an advanced row: show it even with the switch off. */
  advanced?: boolean;
}

function findRevealTarget(request: SettingsRevealRequest): HTMLElement | null {
  if (request.section) return document.querySelector<HTMLElement>(`[data-settings-section="${request.section.replace(/"/g, '\\"')}"]`);
  if (request.label) return document.querySelector<HTMLElement>(`[data-search-label="${request.label.replace(/"/g, '\\"')}"]`);
  return null;
}

/** The advanced blocks an element sits in, itself included. */
function advancedBlocksOf(el: HTMLElement): Set<string> {
  const ids = new Set<string>();
  let at: HTMLElement | null = el.closest<HTMLElement>('[data-advanced-id]');
  while (at) {
    if (at.dataset.advancedId) ids.add(at.dataset.advancedId);
    at = at.parentElement?.closest<HTMLElement>('[data-advanced-id]') ?? null;
  }
  return ids;
}

/** How long a page may take to draw an advanced row it loads first. */
const REVEAL_WAIT_MS = 2000;

export function AdvancedSettingsProvider({ children }: { children: ReactNode }) {
  const show = useSettingsStore((s) => s.showAdvancedSettings);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [revealed, setRevealed] = useState<ReadonlySet<string> | 'probe' | null>(null);
  const [request, setRequest] = useState<SettingsRevealRequest | null>(null);
  const register = useCallback((id: string, isHidden: boolean) => {
    setHidden((prev) => {
      if (prev.has(id) === isHidden) return prev;
      const next = new Set(prev);
      if (isHidden) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<SettingsRevealRequest | null>).detail;
      if (!detail?.advanced || useSettingsStore.getState().showAdvancedSettings) return;
      // Already on screen: nothing to reveal.
      if (findRevealTarget(detail)) return;
      setRequest({ ...detail });
      setRevealed('probe');
    };
    window.addEventListener('settings-reveal', handler);
    return () => window.removeEventListener('settings-reveal', handler);
  }, []);

  // While probing, every advanced block draws: find the target, keep what holds it.
  useEffect(() => {
    if (revealed !== 'probe' || !request) return;
    const deadline = Date.now() + REVEAL_WAIT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      const el = findRevealTarget(request);
      if (el) {
        setRevealed(advancedBlocksOf(el));
        setRequest(null);
        return;
      }
      if (Date.now() < deadline) timer = setTimeout(look, 80);
      else {
        setRevealed(null);
        setRequest(null);
      }
    };
    look();
    return () => { if (timer) clearTimeout(timer); };
  }, [revealed, request]);

  const value = useMemo(() => ({ show, register, revealed }), [show, register, revealed]);
  return (
    <AdvancedSettingsContext.Provider value={value}>
      {children}
      <HiddenAdvancedNotice count={hidden.size} />
    </AdvancedSettingsContext.Provider>
  );
}

/**
 * Whether an advanced block draws, and the attribute that marks it (so a
 * one-off reveal can tell which blocks hold its target). Registers it as
 * hidden while it doesn't draw. `revealed` is true while a search result
 * shows it as a one-off (or looks for its target).
 */
export function useAdvancedVisibility(advanced: boolean | undefined): { visible: boolean; revealed: boolean; marker: { 'data-advanced-id'?: string } } {
  const ctx = useContext(AdvancedSettingsContext);
  const id = useId();
  const revealedHere = ctx !== null && (ctx.revealed === 'probe' || (ctx.revealed !== null && ctx.revealed.has(id)));
  const hidden = Boolean(advanced) && ctx !== null && !ctx.show && !revealedHere;
  const register = ctx?.register;
  useEffect(() => {
    if (!register) return;
    register(id, hidden);
    return () => register(id, false);
  }, [register, id, hidden]);
  return { visible: !hidden, revealed: revealedHere, marker: advanced ? { 'data-advanced-id': id } : {} };
}

function HiddenAdvancedNotice({ count }: { count: number }) {
  const t = useTranslations('settings.advanced_switch');
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  if (count === 0) return null;
  return (
    <Card ground="sunken" data-testid="settings-hidden-advanced" className="xs-set-hidden-note">
      <Text tone="muted">{t('hidden_count', { count })}</Text>
      <Button type="button" variant="link" size="sm" onClick={() => updateSetting('showAdvancedSettings', true)}>
        {t('show')}
      </Button>
    </Card>
  );
}

/** The sidebar switch that reveals advanced rows and sections everywhere. */
export function AdvancedSettingsSwitch() {
  const t = useTranslations('settings.advanced_switch');
  const show = useSettingsStore((s) => s.showAdvancedSettings);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const labelId = useId();
  return (
    <div className="xs-set-advanced-switch">
      <span id={labelId}>{t('label')}</span>
      <SettingLabelContext.Provider value={labelId}>
        <ToggleSwitch checked={show} onChange={(checked) => updateSetting('showAdvancedSettings', checked)} testId="settings-advanced-switch" />
      </SettingLabelContext.Provider>
    </div>
  );
}

/** Wraps a block that is not a SettingItem but should still hide with Advanced off. */
export function AdvancedOnly({ children }: { children: ReactNode }) {
  const { visible, marker } = useAdvancedVisibility(true);
  const show = useContext(AdvancedSettingsContext)?.show ?? true;
  if (!visible) return null;
  // Marked only while it is shown as a one-off, so the page's layout is as before otherwise.
  return show ? <>{children}</> : <div className="contents" {...marker}>{children}</div>;
}

const highlightTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/**
 * Scrolls the section with this id into view, if the open page has it, and
 * flashes the same halo a settings search result gets.
 */
export function scrollToSettingsSection(id: string, root: ParentNode = document): boolean {
  const el = root.querySelector<HTMLElement>(`[data-settings-section="${id.replace(/"/g, '\\"')}"]`);
  if (!el) return false;
  el.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  // Remove + reflow + add restarts the animation on a second click.
  clearTimeout(highlightTimers.get(el));
  el.classList.remove('settings-search-highlight');
  void el.offsetWidth;
  el.classList.add('settings-search-highlight');
  highlightTimers.set(el, setTimeout(() => {
    el.classList.remove('settings-search-highlight');
    highlightTimers.delete(el);
  }, 1800));
  return true;
}

/**
 * The jump row at the top of a page: one button per section on the page,
 * read from the rendered sections so a page needs nothing beyond giving its
 * SettingsSections an id. Hidden while the page has fewer than two.
 */
export function SectionNav() {
  const ref = useRef<HTMLDivElement>(null);
  const [sections, setSections] = useState<{ id: string; title: string }[]>([]);

  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const collect = () => {
      const list = Array.from(host.querySelectorAll<HTMLElement>('[data-settings-section]'))
        // The section's own title, not the heading's text, which also holds
        // the Advanced badge ("Loading & searchAdvanced").
        .map((el) => ({ id: el.dataset.settingsSection ?? '', title: (el.dataset.searchLabel ?? el.querySelector('h3')?.textContent ?? '').trim() }))
        .filter((entry) => entry.id && entry.title);
      setSections((prev) => (
        prev.length === list.length && prev.every((p, i) => p.id === list[i].id && p.title === list[i].title) ? prev : list
      ));
    };
    collect();
    const observer = new MutationObserver(collect);
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} hidden={sections.length < 2} data-testid="settings-section-nav" className="xs-set-jump">
      {sections.map((section) => (
        <Button
          key={section.id}
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => { if (ref.current?.parentElement) scrollToSettingsSection(section.id, ref.current.parentElement); }}
        >
          {section.title}
        </Button>
      ))}
    </div>
  );
}

/** Small marker next to a label of a row that only shows with Advanced on. */
function AdvancedBadge() {
  const t = useTranslations('settings.advanced_switch');
  return <Badge variant="secondary">{t('badge')}</Badge>;
}

/**
 * Lets the controls inside a SettingItem borrow the row's visible label as
 * their accessible name. Without it a bare toggle announces as an unnamed
 * switch, since the row label is a <label> with nothing to point at (#722).
 */
const SettingLabelContext = createContext<string | undefined>(undefined);

interface SettingsSectionProps {
  title: string;
  description?: string;
  children: ReactNode;
  /** Hidden until the Advanced switch is on. */
  advanced?: boolean;
  /** Anchor for section deep links and the in-page jump row. */
  id?: string;
  /** A technical term in the title that gets an info button with its explanation. */
  term?: GlossaryId;
}

/**
 * One section of a settings page: a library Card with the section's heading, its description and
 * its rows (XploreSuite global Settings: PageHeader + Cards of fields).
 */
export function SettingsSection({ title, description, children, advanced, id, term }: SettingsSectionProps) {
  const { visible, marker } = useAdvancedVisibility(advanced);
  if (!visible) return null;
  return (
    <Card data-search-label={title} data-settings-section={id} {...marker} className="xs-set-section">
      <CardHeader>
        <div className="xs-set-section-title">
          <CardTitle as="h3">
            {title}
            {advanced && <AdvancedBadge />}
          </CardTitle>
          {/* Beside the heading, so its name in the headings list stays the title. */}
          {term && <TermInfo id={term} />}
        </div>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="xs-set-rows">{children}</CardContent>
    </Card>
  );
}

interface SettingItemProps {
  label: string;
  description?: string;
  children: ReactNode;
  locked?: boolean;
  /** Hidden until the Advanced switch is on. */
  advanced?: boolean;
  /** Indented under the row above it, for a sub-option of a toggle. */
  nested?: boolean;
  /**
   * A technical term in the label that gets an info button with its
   * explanation. The button sits beside the label, not inside it, so the
   * row's control keeps the label alone as its name.
   */
  term?: GlossaryId;
  /**
   * The label and description above the control, the control as wide as the row (the theme
   * picker, a template editor, a list editor). Without it the control sits beside the label from
   * 640px up.
   */
  wide?: boolean;
}

/** A field that has a name of its own: aria-label, aria-labelledby or a <label>. */
function hasOwnName(el: HTMLElement): boolean {
  if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return true;
  if (el.closest('label')) return true;
  return !!el.id && !!el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`);
}

export function SettingItem({ label, description, children, locked, advanced, nested, term, wide }: SettingItemProps) {
  const labelId = useId();
  const { visible, marker } = useAdvancedVisibility(advanced);
  // A row with one text field, select or textarea and nothing naming it
  // (an <Input> dropped into the row) borrows the row's label, like the
  // toggles do through SettingLabelContext. Rows with several fields name
  // them one by one.
  const controlsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = controlsRef.current;
    if (!box) return;
    const fields = box.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea');
    if (fields.length !== 1) return;
    const field = fields[0];
    if (!hasOwnName(field)) field.setAttribute('aria-labelledby', labelId);
  });
  if (!visible) return null;
  return (
    <div data-search-label={label} {...marker} className="xs-set-row" data-nested={nested ? '' : undefined} data-wide={wide ? '' : undefined}>
      <div className="xs-set-row-text">
        <div className="xs-set-row-label">
          <label id={labelId} className="xs-label">{label}</label>
          {term && <TermInfo id={term} />}
          {advanced && <AdvancedBadge />}
        </div>
        {description && <p className="xs-hint">{description}</p>}
        {locked && <OrgLockedNote />}
      </div>
      <SettingLabelContext.Provider value={labelId}>
        {/* The admin's value stays readable; inert keeps mouse and keyboard off it. */}
        <div ref={controlsRef} className="xs-set-row-control" data-locked={locked ? '' : undefined} inert={locked || undefined}>{children}</div>
      </SettingLabelContext.Provider>
    </div>
  );
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Overrides the enclosing SettingItem label as the accessible name. */
  ariaLabel?: string;
  /** Test hook (data-testid) for integration tests. */
  testId?: string;
}

/** The row's on/off control: the library Switch, named by the row's label. */
export function ToggleSwitch({ checked, onChange, disabled, ariaLabel, testId }: ToggleSwitchProps) {
  const labelledBy = useContext(SettingLabelContext);
  return (
    <Switch
      data-testid={testId}
      checked={checked}
      onCheckedChange={(next) => onChange(next)}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : labelledBy}
    />
  );
}

interface RadioGroupProps {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}

/** One of a few choices, as a row of library buttons; the chosen one is pressed and drawn primary. */
export function RadioGroup({ value, onChange, options }: RadioGroupProps) {
  const labelledBy = useContext(SettingLabelContext);
  return (
    <ButtonGroup role="group" aria-labelledby={labelledBy} className="xs-set-choices">
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          size="sm"
          variant={value === option.value ? 'primary' : 'secondary'}
          aria-pressed={value === option.value}
          // Read by useOptionPreview, which draws the option under the pointer.
          data-option-value={option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </ButtonGroup>
  );
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

/** The library's NativeSelect, labelled by its row (SettingLabelContext). */
export function Select({ value, onChange, options, disabled, className, ariaLabel }: SelectProps) {
  const labelledBy = useContext(SettingLabelContext);
  return (
    <NativeSelect
      wrapperClassName={className}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : labelledBy}
      dir="auto"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </NativeSelect>
  );
}
