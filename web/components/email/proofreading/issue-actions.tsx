"use client";

// What one issue says and what can be done about it: the message, up to five
// suggestions, Ignore, Add to dictionary (spelling) and Turn off this rule.
// Used in the popup on an underline and, in the plain-text composer, in the
// issue list.

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { IssueKindDot } from "@/components/ui/proofreading";
import { Text } from "@/components/ui/text";
import type { DismissAction, PlacedIssue } from "@/lib/proofreading/composer-proofreader";

interface Props {
  issue: PlacedIssue;
  onApply: (issue: PlacedIssue, replacement: string) => void;
  onDismiss: (issue: PlacedIssue, action: DismissAction) => void;
  /** The issue list puts the word first; the popup has it in the text. */
  showWord?: boolean;
  /** Shown when a suggestion could not be put in (the text changed). */
  error?: string | null;
  /** id for the message, which the popup is described by. */
  messageId?: string;
}

export function IssueHeading({ issue }: { issue: PlacedIssue }) {
  const t = useTranslations("proofreading");
  return (
    <Text size="xs" tone="muted" className="flex items-center gap-1.5">
      <IssueKindDot kind={issue.kind} />
      <span>{t(`kind.${issue.kind}`)}</span>
      <span aria-hidden="true">·</span>
      <span className="truncate">{issue.checkerLabel}</span>
    </Text>
  );
}

function Suggestions({ issue, onApply }: Pick<Props, "issue" | "onApply">) {
  const t = useTranslations("proofreading");
  if (!issue.annotation.replacements.length) {
    return <Text as="p" size="sm" tone="muted">{t("popup.no_suggestions")}</Text>;
  }
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={t("popup.suggestions")}>
      {issue.annotation.replacements.map((r) => (
        <Button
          key={r}
          type="button"
          variant="secondary"
          size="sm"
          data-popup-item=""
          data-testid="proofreading-replacement"
          aria-label={t("popup.replace_with", { text: r })}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onApply(issue, r)}
        >
          <bdi dir="auto">{r}</bdi>
        </Button>
      ))}
    </div>
  );
}

export function IssueActions({ issue, onApply, onDismiss, showWord = false, error, messageId }: Props) {
  const t = useTranslations("proofreading");
  const a = issue.annotation;
  return (
    <div className="flex flex-col gap-2">
      <IssueHeading issue={issue} />
      <Text as="p" id={messageId} size="sm" tone="default" dir="auto">
        {showWord && <><Text as="strong" weight="semibold"><bdi>{a.text}</bdi></Text>{": "}</>}
        {a.message}
      </Text>
      <Suggestions issue={issue} onApply={onApply} />
      {issue.alternatives.map((alt) => (
        <div key={alt.key} className="flex flex-col gap-1.5 border-t pt-2">
          <Text size="xs" tone="muted">{t("popup.also", { checker: alt.checkerLabel })}</Text>
          <Text as="p" size="sm" dir="auto">{alt.annotation.message}</Text>
          <Suggestions issue={alt} onApply={onApply} />
        </div>
      ))}
      {error && <Text as="p" size="xs" tone="bad" role="alert">{error}</Text>}
      <div className="flex flex-wrap gap-1 border-t pt-2">
        <Button type="button" variant="quiet" size="sm" data-popup-item="" onMouseDown={(e) => e.preventDefault()} onClick={() => onDismiss(issue, "ignore")}>
          {t("popup.ignore")}
        </Button>
        {issue.kind === "spelling" && (
          <Button type="button" variant="quiet" size="sm" data-popup-item="" onMouseDown={(e) => e.preventDefault()} onClick={() => onDismiss(issue, "dictionary")}>
            {t("popup.add_to_dictionary")}
          </Button>
        )}
        {a.ruleId && (
          <Button
            type="button"
            variant="quiet"
            size="sm"
            data-popup-item=""
            title={a.ruleLabel}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onDismiss(issue, "disable-rule")}
          >
            {t("popup.disable_rule")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** What a screen reader reads for an issue in the list: the word first, as it shows. */
export function issueListLabel(t: ReturnType<typeof useTranslations>, issue: PlacedIssue): string {
  const a = issue.annotation;
  const text = a.replacements.length
    ? t("list_item", { word: a.text, message: a.message, suggestion: a.replacements[0] })
    : t("list_item_no_suggestion", { word: a.text, message: a.message });
  return `${text} (${t(`kind.${issue.kind}`)})`;
}
