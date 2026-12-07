"use client";

import { MoveButtons } from "@/components/ui/move-buttons";
import React, { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "@/stores/toast-store";
import {
  useSettingsStore,
  KEYWORD_PALETTE,
  KEYWORD_PALETTE_ROWS,
  getKeywordVisibility,
  type KeywordDefinition,
  type KeywordVisibility,
} from "@/stores/settings-store";
import { useAuthStore } from "@/stores/auth-store";
import { useEmailStore } from "@/stores/email-store";
import { useFilterStore } from "@/stores/filter-store";
import { SettingsSection, SettingItem, ToggleSwitch, Select, AdvancedOnly } from './settings-section';
import { Plus, Pencil, Trash2, Check, X, Search, ArrowDownAZ } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Banner } from "@/components/ui/banner";
import { Card } from "@/components/ui/card";
import { DividedList } from "@/components/ui/divided-list";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SortableRow } from "@/components/ui/sortable-row";
import { ColorWell, SwatchPicker, type SwatchOption } from "@/components/ui/swatch-picker";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { SwatchDot } from "@/components/ui/swatch-dot";
import { Text } from "@/components/ui/text";
import { KEYWORD_PREFIX } from "@/lib/thread-utils";
import { findUnrecognizedKeywords, type UnrecognizedKeyword } from "@/lib/keyword-discovery";
import {
  buildKeywordTree,
  chooseKeywordId,
  getParentKeywordId,
  hasChildKeywords,
  isKeywordDescendant,
  isKeywordNameTaken,
  type KeywordNode,
  MAX_KEYWORD_ID_LENGTH,
  sortKeywordsByName,
} from "@/lib/keyword-nesting";
import { formatKeyword } from "@/lib/keyword-format";
import { TagBadge } from "@/components/email/tag-badge";
import { isHexTagColor, parseHexColor } from "@/lib/tag-hex-color";

/** The palette as library swatches: one row per shade, each named by its key. */
const SWATCH_ROWS: SwatchOption[][] = KEYWORD_PALETTE_ROWS.map((row) =>
  row.map((colorKey) => ({ value: colorKey, label: colorKey, paletteClassName: KEYWORD_PALETTE[colorKey].dot })),
);

/**
 * Lighter, base and darker shade of each hue, one row per shade. With
 * `allowCustom`, a row under them takes any colour as a code or from the
 * browser's colour dialog.
 */
export function KeywordColorPicker({
  value,
  onChange,
  allowCustom = false,
  onInvalidChange,
  onCodeKeyDown,
}: {
  value: string;
  onChange: (color: string) => void;
  allowCustom?: boolean;
  /** Whether the code field holds something that isn't a colour code, so the form can refuse to save. */
  onInvalidChange?: (invalid: boolean) => void;
  /** Keys in the code field, so Enter and Escape act as in the form's name field. */
  onCodeKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  const t = useTranslations("settings.keywords");
  const isHex = isHexTagColor(value);
  // What the user typed, kept as typed until blur; empty for a palette colour.
  const [code, setCode] = useState(isHex ? value : "");
  // A native colour input can't be empty, so it keeps its last colour.
  const [nativeValue, setNativeValue] = useState(isHex ? value : "#000000");
  const invalid = code.trim().length > 0 && parseHexColor(code) === null;
  const codeId = useId();

  useEffect(() => {
    onInvalidChange?.(invalid);
  }, [invalid, onInvalidChange]);

  return (
    <div className="space-y-2">
      <SwatchPicker
        label={t("color_field")}
        rows={SWATCH_ROWS}
        value={value}
        onChange={(colorKey) => {
          setCode("");
          onChange(colorKey);
        }}
      />
      {allowCustom && (
        <div className="pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Text size="xs" tone="muted">{t("custom_color")}</Text>
            <ColorWell
              aria-label={t("pick_custom_color")}
              data-testid="tag-color-native"
              value={isHex ? value : nativeValue}
              onChange={(e) => {
                const hex = parseHexColor(e.target.value);
                if (!hex) return;
                setNativeValue(hex);
                setCode(hex);
                onChange(hex);
              }}
            />
            <div className="w-28">
              <Input
                size="sm"
                mono
                type="text"
                aria-label={t("color_code")}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? `${codeId}-error` : undefined}
                data-testid="tag-color-hex"
                placeholder="#1a73e8"
                spellCheck={false}
                autoComplete="off"
                maxLength={7}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  const hex = parseHexColor(e.target.value);
                  if (hex) {
                    setNativeValue(hex);
                    onChange(hex);
                  }
                }}
                onBlur={() => {
                  const hex = parseHexColor(code);
                  if (hex) setCode(hex);
                }}
                onKeyDown={onCodeKeyDown}
              />
            </div>
          </div>
          {invalid && <Text as="p" size="xs" tone="bad" id={`${codeId}-error`} className="mt-1">{t("invalid_color")}</Text>}
        </div>
      )}
    </div>
  );
}

function KeywordRow({
  keyword,
  keywords,
  onEdit,
  onDelete,
  onVisibilityChange,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  isDragOver,
  isDragging,
  index,
  count,
  onMove,
}: {
  keyword: KeywordDefinition;
  keywords: KeywordDefinition[];
  onEdit: () => void;
  onDelete: () => void;
  onVisibilityChange: (visibility: KeywordVisibility) => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
  isDragOver: boolean;
  isDragging: boolean;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
}) {
  const t = useTranslations("settings.keywords");
  const hasChildren = hasChildKeywords(keyword.id, keywords);
  const tagLabel = keyword.label || keyword.id;
  // The keyword the server stores is a detail for people who asked for the
  // advanced settings: a tooltip on the tag, not a line of its own.
  const showAdvanced = useSettingsStore((s) => s.showAdvancedSettings);
  const visibilityOptions = [
    { value: "show", label: t("visibility.show") },
    { value: "unread", label: t("visibility.unread") },
    { value: "hide", label: t("visibility.hide") },
  ];

  return (
    <SortableRow
      grip="pointer"
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      dragging={isDragging}
      dropTarget={isDragOver}
      className="group"
    >
      {/* On a phone the name gets a line of its own, the controls wrap under it. */}
      <div
        className="flex min-w-0 flex-1 max-sm:basis-full"
        title={showAdvanced ? KEYWORD_PREFIX + keyword.id : undefined}
      >
        <TagBadge tagId={keyword.id} variant="badge" />
      </div>
      <Select
        value={getKeywordVisibility(keyword)}
        onChange={(value) => onVisibilityChange(value as KeywordVisibility)}
        options={visibilityOptions}
        ariaLabel={t("visibility_field")}
      />
      {/* The order without dragging; always shown, not only on hover. */}
      <MoveButtons index={index} count={count} name={tagLabel} onMove={onMove} />
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
        <IconButton label={t("edit_tag", { name: tagLabel })} title={t("edit")} onClick={onEdit} tone="muted">
          <Pencil />
        </IconButton>
        <IconButton
          label={t("delete_tag", { name: tagLabel })}
          title={hasChildren ? t("has_children_delete") : t("delete")}
          onClick={onDelete}
          disabled={hasChildren}
          tone="danger"
        >
          <Trash2 />
        </IconButton>
      </div>
    </SortableRow>
  );
}

function KeywordEditForm({
  initial,
  keywords,
  existingIds,
  nestedTags,
  onSave,
  onCancel,
}: {
  initial?: KeywordDefinition;
  keywords: KeywordDefinition[];
  existingIds: string[];
  nestedTags: boolean;
  onSave: (keyword: KeywordDefinition) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("settings.keywords");
  const [label, setLabel] = useState(initial?.label || "");
  const [color, setColor] = useState(initial?.color || "blue");
  const [parentId, setParentId] = useState(initial ? getParentKeywordId(initial.id) ?? "" : "");
  const isEditing = !!initial;

  // Renaming or re-parenting a tag rewrites the keyword on every message below
  // it, and this client only knows about the tags in its own settings - the
  // server may hold nested keywords created elsewhere. Freeze the identity of a
  // tag that has children and allow the color to change.
  const isLocked = !!initial && hasChildKeywords(initial.id, keywords);

  // A name with no slug of its own (Cyrillic, Greek, CJK...) or one whose
  // slug another tag has still gets an id; only the same name twice under
  // one parent is refused, and only when the name or parent changes, so two
  // same-named tags from before can still get a new colour.
  // An edit that keeps the parent and the slug of the name (a colour, case
  // or punctuation change) keeps the id, so no mail or filter is rewritten.
  const normalizedId = isLocked && initial
    ? initial.id
    : chooseKeywordId(parentId || null, label, existingIds, initial?.id, initial ? initial.label ?? "" : undefined);
  const keepsPlace = !!initial && label.trim() === (initial.label ?? "").trim() && (parentId || null) === getParentKeywordId(initial.id);
  const isDuplicate = !isLocked && !keepsPlace && isKeywordNameTaken(keywords, parentId || null, label, initial?.id);
  // Only a new or changed id has to fit: a longer one that predates the limit
  // is already on the messages, and an edit that keeps it, such as a colour
  // change, leaves it as it is.
  const isTooLong = normalizedId.length > MAX_KEYWORD_ID_LENGTH && normalizedId !== initial?.id;
  const [colorInvalid, setColorInvalid] = useState(false);
  const isValid = normalizedId.length > 0 && label.trim().length > 0 && !isDuplicate && !isTooLong && !colorInvalid;

  // Every tag is a candidate parent except the one being edited and anything
  // already below it, which would detach the branch from its own root.
  const parentOptions: { value: string; label: string }[] = [{ value: "", label: t("no_parent") }];
  const collectParentOptions = (nodes: KeywordNode[]) => {
    for (const node of nodes) {
      if (initial && (node.id === initial.id || isKeywordDescendant(node.id, initial.id))) continue;
      parentOptions.push({ value: node.id, label: formatKeyword(node.id, keywords, true) });
      collectParentOptions(node.children);
    }
  };
  collectParentOptions(buildKeywordTree(keywords));

  const handleSave = () => {
    if (!isValid) return;
    if (isLocked && initial) {
      onSave({ ...initial, color });
      return;
    }
    onSave({ id: normalizedId, label: label.trim(), color });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleSave();
    // Like folders, calendars and address books: Escape cancels.
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  return (
    <Card ground="sunken" className="space-y-3 p-3">
      {nestedTags && (
        <Field label={t("parent_field")}>
          <NativeSelect
            size="sm"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            disabled={isLocked}
            wrapperClassName="w-full"
          >
            {parentOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <Field
        label={t("label_field")}
        error={isDuplicate ? t("name_exists") : isTooLong ? t("too_long", { max: MAX_KEYWORD_ID_LENGTH }) : undefined}
        hint={(nestedTags && normalizedId.length > 0) || isLocked ? (
          <>
            {nestedTags && normalizedId.length > 0 && (
              <Text as="span" className="block break-all" mono>{KEYWORD_PREFIX + normalizedId}</Text>
            )}
            {isLocked && <span className="block">{t("has_children_locked")}</span>}
          </>
        ) : undefined}
      >
        <Input
          size="sm"
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          disabled={isLocked}
          placeholder={t("label_placeholder")}
          autoFocus
          maxLength={30}
          onKeyDown={handleKeyDown}
        />
      </Field>
      <div>
        <Text as="p" size="xs" weight="medium" tone="muted" className="mb-1.5">
          {t("color_field")}
        </Text>
        <KeywordColorPicker
          value={color}
          onChange={setColor}
          allowCustom
          onInvalidChange={setColorInvalid}
          onCodeKeyDown={handleKeyDown}
        />
      </div>
      <div className="flex items-center gap-2 justify-end">
        <Button type="button" size="sm" variant="secondary" onClick={onCancel} leadingIcon={<X className="xs-ic" data-size="xs" aria-hidden="true" />}>
          {t("cancel")}
        </Button>
        <Button type="button" size="sm" onClick={handleSave} disabled={!isValid} leadingIcon={<Check className="xs-ic" data-size="xs" aria-hidden="true" />}>
          {isEditing ? t("save") : t("add")}
        </Button>
      </div>
    </Card>
  );
}

/**
 * One found keyword, with the name and colour it would be adopted under.
 *
 * The id is shown but not editable. It is what the messages already say, and
 * rewording it would create a tag pointing at nothing while leaving the real
 * one just as invisible as before - which is the whole problem being fixed.
 */
function UnrecognizedKeywordRow({
  entry,
  draft,
  onChange,
  onAdd,
}: {
  entry: UnrecognizedKeyword;
  draft: { label: string; color: string };
  onChange: (draft: { label: string; color: string }) => void;
  onAdd: () => void;
}) {
  const t = useTranslations("settings.keywords");
  const [pickingColor, setPickingColor] = useState(false);
  const canAdd = draft.label.trim().length > 0;

  return (
    <div className="space-y-2 py-2.5 px-3">
      <div className="flex items-center gap-2">
        <IconButton
          label={t("color_field")}
          aria-expanded={pickingColor}
          onClick={() => setPickingColor((open) => !open)}
        >
          <SwatchDot size="lg" paletteClassName={KEYWORD_PALETTE[draft.color]?.dot ?? KEYWORD_PALETTE.gray.dot} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <Input
            size="sm"
            type="text"
            value={draft.label}
            onChange={(e) => onChange({ ...draft, label: e.target.value })}
            placeholder={t("label_placeholder")}
            maxLength={30}
            aria-label={t("label_field")}
            onKeyDown={(e) => e.key === "Enter" && canAdd && onAdd()}
          />
        </div>
        <Button type="button" size="sm" onClick={onAdd} disabled={!canAdd} leadingIcon={<Plus className="xs-ic" data-size="xs" aria-hidden="true" />}>
          {t("add")}
        </Button>
      </div>
      <Text as="div" size="xs" tone="muted" className="flex items-center gap-2">
        <Text mono truncate className="min-w-0" title={entry.keyword}>
          {entry.keyword}
        </Text>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{t("unrecognized.messages", { count: entry.count })}</span>
      </Text>
      {pickingColor && (
        <KeywordColorPicker
          value={draft.color}
          onChange={(color) => {
            onChange({ ...draft, color });
            setPickingColor(false);
          }}
        />
      )}
    </div>
  );
}

/**
 * Tags that exist on the server but not in these settings.
 *
 * A tag is a keyword on the messages plus a name and colour held only here, so
 * losing this browser's settings hides tags that are still perfectly intact on
 * the server: the mail keeps its `$label:q3-invoices`, and nothing left knows
 * that keyword was ever called anything. Scanning finds those keywords and
 * offers them back, named as well as an id can be read, so recovering a tag
 * does not depend on the user remembering its exact spelling.
 *
 * The scan is on demand rather than automatic. It walks the message list a page
 * at a time - the only way to find keywords in JMAP - which is far too much
 * work to spend on merely opening a settings page.
 */
function UnrecognizedKeywords() {
  const t = useTranslations("settings.keywords");
  const { emailKeywords, nestedTags, addKeyword } = useSettingsStore();
  const { client } = useAuthStore();
  const { fetchTagCounts } = useEmailStore();
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState({ scanned: 0, total: 0 });
  const [scan, setScan] = useState<{ found: UnrecognizedKeyword[]; complete: boolean; scanned: number; total: number } | null>(null);
  const [error, setError] = useState(false);
  // Edits keyed by tag id, so a name typed into one row survives the others
  // being added and the list re-rendering without it.
  const [drafts, setDrafts] = useState<Record<string, { label: string; color: string }>>({});
  const abortRef = useRef<AbortController | null>(null);

  // A scan in flight has no reason to keep paging once nobody is watching.
  useEffect(() => () => abortRef.current?.abort(), []);

  const handleScan = async () => {
    if (!client) return;
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setIsScanning(true);
    setError(false);
    setProgress({ scanned: 0, total: 0 });
    try {
      const result = await client.discoverKeywords({
        signal: controller.signal,
        onProgress: (scanned, total) => {
          if (!controller.signal.aborted) setProgress({ scanned, total });
        },
      });
      if (controller.signal.aborted) return;
      setScan({
        found: findUnrecognizedKeywords(result.keywords, emailKeywords, nestedTags),
        complete: result.complete,
        scanned: result.scanned,
        total: result.total,
      });
    } catch (err) {
      console.error("Failed to scan for unrecognized keywords:", err);
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setIsScanning(false);
    }
  };

  const handleAdd = (entries: UnrecognizedKeyword[]) => {
    for (const entry of entries) {
      const draft = drafts[entry.id] ?? entry;
      const label = draft.label.trim();
      if (!label) continue;
      addKeyword({ id: entry.id, label, color: draft.color });
    }
    if (client) fetchTagCounts(client);
  };

  // Anything added - here or by hand while the results sat on screen - stops
  // being unrecognized, so the list is filtered against the definitions on every
  // render rather than spliced when a row is used.
  const known = new Set(emailKeywords.map((keyword) => keyword.id.toLowerCase()));
  const pending = (scan?.found ?? []).filter((entry) => !known.has(entry.id.toLowerCase()));
  const addable = pending.filter((entry) => (drafts[entry.id]?.label ?? entry.label).trim().length > 0);

  return (
    <div className="space-y-3 pt-4 mt-4">
      <Separator />
      <div>
        <Text as="h4" size="sm" weight="medium">{t("unrecognized.title")}</Text>
        <Text as="p" size="xs" tone="muted" className="mt-0.5">{t("unrecognized.description")}</Text>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={handleScan}
          disabled={isScanning || !client}
          leadingIcon={isScanning ? <Spinner size="sm" tone="current" /> : <Search className="xs-ic" data-size="xs" aria-hidden="true" />}
        >
          {scan && !isScanning ? t("unrecognized.rescan") : t("unrecognized.scan")}
        </Button>
        {isScanning && (
          <Text size="xs" tone="muted" role="status">
            {t("unrecognized.scanning", { scanned: progress.scanned, total: progress.total })}
          </Text>
        )}
        {isScanning && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              abortRef.current?.abort();
              setIsScanning(false);
            }}
            leadingIcon={<X className="xs-ic" data-size="xs" aria-hidden="true" />}
          >
            {t("cancel")}
          </Button>
        )}
        {pending.length > 1 && !isScanning && (
          <Button
            type="button"
            size="sm"
            onClick={() => handleAdd(addable)}
            disabled={addable.length === 0}
            leadingIcon={<Plus className="xs-ic" data-size="xs" aria-hidden="true" />}
          >
            {t("unrecognized.add_all", { count: addable.length })}
          </Button>
        )}
      </div>

      {error && <Text as="p" size="xs" tone="bad">{t("unrecognized.error")}</Text>}

      {scan && !isScanning && !scan.complete && (
        <Text as="p" size="xs" tone="muted">
          {t("unrecognized.partial", { scanned: scan.scanned, total: scan.total })}
        </Text>
      )}

      {scan && !isScanning && pending.length === 0 && !error && (
        <Text as="p" size="xs" tone="muted">{t("unrecognized.none")}</Text>
      )}

      {pending.length > 0 && (
        <DividedList as="div">
          {pending.map((entry) => (
            <UnrecognizedKeywordRow
              key={entry.id}
              entry={entry}
              draft={drafts[entry.id] ?? { label: entry.label, color: entry.color }}
              onChange={(draft) => setDrafts((current) => ({ ...current, [entry.id]: draft }))}
              onAdd={() => handleAdd([entry])}
            />
          ))}
        </DividedList>
      )}
    </div>
  );
}

export function KeywordSettings() {
  const t = useTranslations("settings.keywords");
  const tNotifications = useTranslations("notifications");
  const locale = useLocale();
  const { emailKeywords, nestedTags, addKeyword, updateKeyword, renameKeyword, removeKeyword, reorderKeywords, updateSetting } =
    useSettingsStore();
  const { client } = useAuthStore();
  const { fetchTagCounts } = useEmailStore();
  const renameKeywordInFilters = useFilterStore((state) => state.renameKeywordInFilters);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const existingIds = emailKeywords.map((k) => k.id);

  const handleDragStart = (index: number) => {
    setDragIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (index !== dragOverIndex) setDragOverIndex(index);
  };

  const moveKeyword = (from: number, to: number) => {
    if (from === to || to < 0 || to >= emailKeywords.length) return;
    const reordered = [...emailKeywords];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    reorderKeywords(reordered);
  };

  const handleDrop = (index: number) => {
    if (dragIndex !== null) moveKeyword(dragIndex, index);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleAdd = (keyword: KeywordDefinition) => {
    addKeyword(keyword);
    setIsAdding(false);
  };

  const handleEdit = async (keyword: KeywordDefinition) => {
    const oldId = editingId;
    if (!oldId) return;

    const idChanged = oldId !== keyword.id;

    if (idChanged && client) {
      setIsMigrating(true);
      const oldJmapKeyword = `$label:${oldId}`;
      const newJmapKeyword = `$label:${keyword.id}`;
      try {
        const migration = await client.migrateKeyword(oldJmapKeyword, newJmapKeyword);
        renameKeyword(oldId, keyword);
        fetchTagCounts(client);
        if (migration.refused > 0) {
          // Some mail kept the old keyword. The definition still follows the
          // messages that did move; the rest is what the warning is about.
          toast.warning(t("migration_error"));
        }
      } catch (error) {
        console.error("Failed to migrate keyword:", error);
        toast.error(t("migration_error"));
        setIsMigrating(false);
        return;
      }

      // The messages now carry the new keyword, so the definition is right
      // whatever happens next. Filter rules name the same id and would go on
      // tagging new mail under the old one, so follow the rename into them -
      // and say so when a rule is left behind, since only the user can fix a
      // hand-edited script.
      let rewroteFilters = false;
      try {
        const outcome = await renameKeywordInFilters(client, oldId, keyword.id);
        rewroteFilters = outcome.changed > 0;
        if (outcome.unhandled > 0) {
          toast.warning(t("filters_migration_error"));
        }
      } catch (error) {
        console.error("Failed to migrate keyword in filters:", error);
        toast.warning(t("filters_migration_error"));
      }

      if (rewroteFilters) {
        // Mail delivered between the migration above and the rewrite was still
        // tagged by the old rule, and the migration has already passed it by.
        // Sweep once more now that no rule can write the old keyword. A failure
        // here is about the messages, not the filters, so it says so.
        try {
          await client.migrateKeyword(oldJmapKeyword, newJmapKeyword);
          fetchTagCounts(client);
        } catch (error) {
          console.error("Failed to sweep up mail tagged during the rename:", error);
          toast.error(t("migration_error"));
        }
      }

      setIsMigrating(false);
    } else {
      updateKeyword(oldId, { label: keyword.label, color: keyword.color });
    }

    setEditingId(null);
  };

  // A tag can be put back as it was, so it goes at once with an Undo (R3).
  const handleDelete = (id: string) => {
    const before = useSettingsStore.getState().emailKeywords;
    const index = before.findIndex((k) => k.id === id);
    const removed = before[index];
    if (!removed) return;
    removeKeyword(id);
    toast.success(t("deleted"), {
      action: {
        label: tNotifications("rule_undo"),
        onClick: () => {
          const now = useSettingsStore.getState().emailKeywords;
          if (now.some((k) => k.id === id)) return;
          const restored = [...now];
          restored.splice(Math.min(index, restored.length), 0, removed);
          reorderKeywords(restored);
        },
      },
    });
  };

  // A one-off sort: the result is the manual order from then on, so dragging
  // and the move buttons go on working, and Undo puts the old order back.
  const sortedKeywords = sortKeywordsByName(emailKeywords, locale);
  const alreadySorted = sortedKeywords.every((keyword, index) => keyword === emailKeywords[index]);
  const handleSort = () => {
    const before = useSettingsStore.getState().emailKeywords.map((k) => k.id);
    reorderKeywords(sortKeywordsByName(useSettingsStore.getState().emailKeywords, locale));
    toast.success(t("sorted"), {
      action: {
        label: tNotifications("rule_undo"),
        onClick: () => {
          // Tags added or deleted since stay as they are now.
          const now = useSettingsStore.getState().emailKeywords;
          const rank = new Map(before.map((id, index) => [id, index]));
          const position = (id: string) => rank.get(id) ?? before.length;
          reorderKeywords([...now].sort((a, b) => position(a.id) - position(b.id)));
        },
      },
    });
  };

  const handleVisibilityChange = (id: string, visibility: KeywordVisibility) => {
    updateKeyword(id, { visibility });
  };

  return (
    <SettingsSection id="tags" title={t("title")} description={t("description")}>
      <SettingItem label={t("nesting.label")} description={t("nesting.description")}>
        <ToggleSwitch
          checked={nestedTags}
          onChange={(checked) => updateSetting("nestedTags", checked)}
        />
      </SettingItem>

      <div className="space-y-2">
        {isMigrating && (
          <Banner variant="info" layout="callout" role="status" icon={<Spinner size="sm" tone="current" />}>
            {t("migrating")}
          </Banner>
        )}
        {emailKeywords.length === 0 && !isAdding && (
          <Text as="p" size="sm" tone="muted">{t("empty")}</Text>
        )}
        {emailKeywords.map((keyword, index) =>
          editingId === keyword.id ? (
            <KeywordEditForm
              key={keyword.id}
              initial={keyword}
              keywords={emailKeywords}
              existingIds={existingIds.filter((id) => id !== keyword.id)}
              nestedTags={nestedTags}
              onSave={handleEdit}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <KeywordRow
              key={keyword.id}
              keyword={keyword}
              keywords={emailKeywords}
              onEdit={() => {
                setEditingId(keyword.id);
                setIsAdding(false);
              }}
              onDelete={() => handleDelete(keyword.id)}
              onVisibilityChange={(visibility) => handleVisibilityChange(keyword.id, visibility)}
              onDragStart={() => handleDragStart(index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDrop={() => handleDrop(index)}
              onDragEnd={handleDragEnd}
              isDragOver={dragOverIndex === index && dragIndex !== index}
              isDragging={dragIndex === index}
              index={index}
              count={emailKeywords.length}
              onMove={moveKeyword}
            />
          )
        )}

        {isAdding ? (
          <KeywordEditForm
            keywords={emailKeywords}
            existingIds={existingIds}
            nestedTags={nestedTags}
            onSave={handleAdd}
            onCancel={() => setIsAdding(false)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsAdding(true);
                setEditingId(null);
              }}
              leadingIcon={<Plus className="xs-ic" aria-hidden="true" />}
            >
              {t("add_keyword")}
            </Button>
            {emailKeywords.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSort}
                disabled={alreadySorted}
                tone="muted"
                data-testid="tags-sort-az"
                leadingIcon={<ArrowDownAZ className="xs-ic" aria-hidden="true" />}
              >
                {t("sort_az")}
              </Button>
            )}
          </div>
        )}
      </div>

      <AdvancedOnly>
        <UnrecognizedKeywords />
      </AdvancedOnly>
    </SettingsSection>
  );
}
