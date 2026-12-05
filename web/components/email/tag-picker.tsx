"use client";

import { useContext, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "@/components/icons";
import { ContextMenuItems } from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { PickerRow } from "@/components/ui/picker-row";
import { SearchField } from "@/components/ui/search-field";
import { Separator } from "@/components/ui/separator";
import { SwatchDot } from "@/components/ui/swatch-dot";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { useSettingsStore, KEYWORD_PALETTE_ROWS } from "@/stores/settings-store";
import { SharedTagsSaveDeferredError, saveSharedTags, sharedTagsKey } from "@/stores/shared-tags-store";
import { toast } from "@/stores/toast-store";
import { MetadataTooLargeError } from "@/lib/jmap/bulwark-metadata";
import { buildKeywordTree, chooseKeywordId, isKeywordNameTaken, MAX_KEYWORD_ID_LENGTH, type KeywordNode } from "@/lib/keyword-nesting";
import { useKeywordFormat } from "@/hooks/use-keyword-format";
import { useRestriction } from "@/hooks/use-restriction";
import {
  TagScopeContext,
  clientForLogin,
  maySetSharedTags,
  useAccountTags,
  useInboxRights,
  type TagScope,
} from "@/hooks/use-account-tags";

/** Below this many tags a filter box costs more room than it saves. */
const SEARCH_THRESHOLD = 10;

const NO_IDS: string[] = [];

/**
 * The list of tags to apply to a message.
 *
 * Shared by all four places one appears - the toolbar popover, the overflow
 * flyout, the mobile sheet and the context menu - because they had drifted into
 * four different dot sizes, check alignments and separators, and only one of
 * them capped its height.
 *
 * Nested tags are drawn as a tree rather than repeating the parent's name on
 * every child. Filtering flattens it: with a query the hierarchy is noise, and
 * the full path is what gets matched.
 */
export function TagPicker({
  selectedIds,
  partialIds = NO_IDS,
  onToggle,
  touch = false,
  scope,
}: {
  selectedIds: string[];
  /**
   * Tags only some of the messages carry, when the picker stands for a
   * selection of several. Drawn with a dash instead of a check.
   */
  partialIds?: string[];
  onToggle: (tagId: string) => void;
  /** Larger hit areas for the mobile sheet. */
  touch?: boolean;
  /**
   * The account whose tags to offer (a group account offers its shared
   * tags). Undefined: the TagScopeContext around the picker; null: the
   * user's own tags.
   */
  scope?: TagScope | null;
}) {
  const t = useTranslations("email_viewer");
  const tShared = useTranslations("shared_tags");
  const contextScope = useContext(TagScopeContext);
  const effectiveScope = scope === undefined ? contextScope : scope;
  const { definitions: keywords, shared } = useAccountTags(scope);
  const nestedTags = useSettingsStore((state) => state.nestedTags);
  const { tagName, tagColor } = useKeywordFormat(scope);
  const [query, setQuery] = useState("");
  const addKeyword = useSettingsStore((state) => state.addKeyword);
  // "New tag" right here (MAIL-31): a name field in the picker; the tag gets
  // the next colour of the palette and goes straight onto the message. It
  // joins the list on offer: the user's own tags, or in a group account the
  // group's shared tags. A personal tag would show there to nobody by its
  // name, so a member who may not change the shared tags gets no "New tag".
  const { locked: sharedLocked } = useRestriction("sharedTags");
  const inboxRights = useInboxRights(effectiveScope, shared);
  const mayCreate = !shared || (!sharedLocked && maySetSharedTags(inboxRights));
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newName, setNewName] = useState("");
  const newId = chooseKeywordId(null, newName, keywords.map((k) => k.id));
  const newError = !newName.trim() ? null
    : isKeywordNameTaken(keywords, null, newName) ? t("tag_exists")
    : newId.length > MAX_KEYWORD_ID_LENGTH ? t("tag_name_invalid")
    : null;
  const createTag = async () => {
    if (!newName.trim() || newError || saving || !mayCreate) return;
    const palette = KEYWORD_PALETTE_ROWS[1];
    const tag = { id: newId, label: newName.trim(), color: palette[keywords.length % palette.length] };
    if (shared) {
      const client = effectiveScope ? clientForLogin(effectiveScope.loginId) : null;
      if (!effectiveScope || !client) return;
      setSaving(true);
      try {
        await saveSharedTags(sharedTagsKey(effectiveScope.loginId, effectiveScope.accountId), effectiveScope.accountId, client, [
          { id: tag.id, value: { label: tag.label, color: tag.color } },
        ]);
      } catch (error) {
        if (error instanceof SharedTagsSaveDeferredError) {
          // Kept and shown; sent again when the server answers.
          toast.warning(tShared("save_failed"));
        } else {
          toast.error(error instanceof MetadataTooLargeError ? tShared("too_many") : tShared("save_failed"));
          return;
        }
      } finally {
        setSaving(false);
      }
    } else {
      addKeyword(tag);
    }
    setCreating(false);
    setNewName("");
    onToggle(tag.id);
  };

  const trimmedQuery = query.trim().toLowerCase();

  /**
   * Tags on the message this client has no definition for - set from another
   * client, or outliving the tag they were made with. Listing them is the only
   * way to take one off, and they leave the list as they are deselected because
   * nothing but the message itself records that they exist.
   */
  const unknownIds = useMemo(
    () =>
      [...selectedIds, ...partialIds]
        .filter((id) => !keywords.some((keyword) => keyword.id === id))
        .sort((a, b) => tagName(a).localeCompare(tagName(b))),
    // `tagName` is rebuilt whenever the definitions or the nesting setting change.
    [selectedIds, partialIds, keywords, tagName],
  );

  const showSearch = keywords.length + unknownIds.length >= SEARCH_THRESHOLD;

  const matches = useMemo(
    () =>
      trimmedQuery
        ? [...keywords.map((keyword) => keyword.id), ...unknownIds].filter((id) =>
            tagName(id).toLowerCase().includes(trimmedQuery),
          )
        : [],
    [keywords, unknownIds, trimmedQuery, tagName],
  );

  const tree = useMemo(
    () => (nestedTags ? buildKeywordTree(keywords) : keywords.map((k) => ({ ...k, children: [], depth: 0 }))),
    [keywords, nestedTags],
  );

  const rowSize = touch ? "touch" : "md";

  const renderRow = (id: string, label: string) => {
    const isActive = selectedIds.includes(id);
    const isPartial = !isActive && partialIds.includes(id);
    return (
      <PickerRow
        key={id}
        role="menuitemcheckbox"
        aria-checked={isActive ? true : isPartial ? "mixed" : false}
        data-selected={isActive ? "true" : undefined}
        size={rowSize}
        icon={<SwatchDot paletteClassName={tagColor(id).dot} size={touch ? "lg" : "md"} />}
        mark={isActive ? "check" : isPartial ? "mixed" : null}
        onClick={() => onToggle(id)}
        title={tagName(id)}
      >
        {label}
      </PickerRow>
    );
  };

  const renderBranch = (nodes: KeywordNode[]) =>
    nodes.map((node) => (
      <div key={node.id}>
        {renderRow(node.id, node.depth === 0 ? tagName(node.id) : node.label)}
        {node.children.length > 0 && <div className="ps-4">{renderBranch(node.children)}</div>}
      </div>
    ));

  return (
    <>
      {shared && (
        <Text
          as="p"
          size="xs"
          tone="muted"
          className={touch ? "px-4 pb-2" : "px-3 pb-1"}
          data-testid="tag-picker-shared"
        >
          {tShared("picker_heading")}
        </Text>
      )}
      {showSearch && (
        <div className={touch ? "px-3 pb-2" : "px-2 pb-1"}>
          <SearchField
            size={touch ? "md" : "sm"}
            value={query}
            onValueChange={setQuery}
            placeholder={t("tag_filter_placeholder")}
            aria-label={t("tag_filter_placeholder")}
          />
        </div>
      )}

      {/* The rows are the menu; the filter above and the new tag's name below are fields beside it
          (a menu may own only its items), and the panel around them is a group. */}
      <ContextMenuItems label={t("tag")}>
      <div className="max-h-[min(20rem,60vh)] overflow-y-auto">
        {trimmedQuery ? (
          matches.length > 0 ? (
            matches.map((id) => renderRow(id, tagName(id)))
          ) : (
            // A row that can't be picked, so the menu is never empty of items.
            <Text as="div" role="menuitem" aria-disabled="true" tone="muted" className="px-3 py-2">{t("tag_no_matches")}</Text>
          )
        ) : (
          <>
            {renderBranch(tree)}
            {unknownIds.length > 0 && (
              <>
                {keywords.length > 0 && <Separator className="my-1" />}
                {unknownIds.map((id) => renderRow(id, tagName(id)))}
              </>
            )}
          </>
        )}
      </div>
      {mayCreate && !creating && (
        <>
          <Separator className="my-1" />
          <PickerRow muted size={rowSize} icon={<Plus className="xs-ic" />} onClick={() => setCreating(true)} data-testid="tag-picker-new">
            {t("new_tag")}
          </PickerRow>
        </>
      )}
      </ContextMenuItems>
      {mayCreate && creating && <Separator className="my-1" />}
      {mayCreate && creating && (
        <div className={cn(touch ? "px-3 pb-2" : "px-2 pb-1")}>
          <Input
            type="text"
            size="sm"
            autoFocus
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); void createTag(); }
            }}
            placeholder={t("new_tag_placeholder")}
            aria-label={t("new_tag_placeholder")}
            aria-invalid={!!newError}
            aria-busy={saving || undefined}
            readOnly={saving}
          />
          {newError && <Text as="p" role="alert" size="xs" tone="bad" className="mt-1">{newError}</Text>}
        </div>
      )}
    </>
  );
}
