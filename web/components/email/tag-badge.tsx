"use client";

import { useTranslations } from "next-intl";
import { Tag } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { useKeywordFormat } from "@/hooks/use-keyword-format";
import type { TagScope } from "@/hooks/use-account-tags";
import { useShortenedText } from "@/hooks/use-shortened-text";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * How much room the surface has for a tag.
 * - `badge` names the tag; `dot` shows its colour and first letter (and the
 *   whole name with "Show colour names" on).
 */
export type TagBadgeVariant = "badge" | "dot";

/**
 * The lozenge shape (the library's Tag, styles/data.css .xs-tag), shared so anything standing next to
 * a tag lines up with it rather than approximating its padding and text size.
 */
export const TAG_LOZENGE_CLASS = "xs-tag";

/**
 * The row a group of tags sits in. Using it for neighbouring lozenges too keeps
 * the spacing between them the same as the spacing within them - a wider gap on
 * one side is what makes a neighbour look indented.
 */
export const TAG_GROUP_CLASS = "flex shrink-0 items-center gap-1";

/**
 * A tag, drawn the one way tags are drawn: the library's library Tag in the
 * user's tag colour (the palette classes are the user's data).
 *
 * The lozenge carries the colour in its border and text rather than pairing a
 * swatch with plain text: the name is the tag, and the colour is how you pick
 * it out of a row at a glance.
 *
 * A deep name shortens to fit its own box (`Work/../Acme`) before the browser
 * clips it, so the outermost and innermost levels survive.
 */
export function TagBadge({
  tagId,
  variant,
  onRemove,
  className,
  scope,
}: {
  tagId: string;
  variant: TagBadgeVariant;
  /**
   * Takes the tag off the message. Only the named form offers it - a dot is the
   * size of the control it would have to hold.
   */
  onRemove?: () => void;
  className?: string;
  /** The message's account (useEmailTagScope); undefined: TagScopeContext. */
  scope?: TagScope | null;
}) {
  const t = useTranslations("email_viewer");
  const { tagName, tagNameCandidates, tagColor } = useKeywordFormat(scope);
  const [labelRef, shortenedName] = useShortenedText(tagNameCandidates(tagId));
  const color = tagColor(tagId);
  const name = tagName(tagId);
  const showColorNames = useSettingsStore((st) => st.showColorNames);
  const palette = cn(color.fill, color.border, color.text);

  // "Show colour names" (Settings > Accessibility): the named form even where
  // only a dot fits, so no tag is told apart by its colour alone.
  if (variant === "dot" && !showColorNames) {
    // Not colour alone either way: the dot carries the tag's first letter,
    // in the lozenge's own colours (WCAG 1.4.1).
    const initial = [...name.trim()][0]?.toLocaleUpperCase() ?? "";
    return (
      <Tag tone="label" shape="dot" paletteClassName={palette} className={className} title={name} data-tag-dot="">
        <span aria-hidden="true">{initial}</span>
        <span className="sr-only">{name}</span>
      </Tag>
    );
  }

  return (
    <Tag
      tone="label"
      truncate
      paletteClassName={palette}
      className={cn("max-w-[12rem]", className)}
      title={name}
      textRef={labelRef}
      onRemove={onRemove}
      removeLabel={onRemove ? t("remove_tag") : undefined}
    >
      {shortenedName}
    </Tag>
  );
}
