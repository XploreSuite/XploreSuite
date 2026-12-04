"use client";

import { useState, useRef, useCallback, useMemo } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Banner } from "@/components/ui/banner";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { useDiscardChanges } from "@/components/settings/use-discard-changes";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { parseScript } from "@/lib/sieve/parser";
import { isOwnRule } from "@/lib/jmap/sieve-types";

/** Rules made in the visual builder (not external or opaque blocks). */
function hasVisualRules(script: string): boolean {
  const parsed = parseScript(script);
  return !parsed.isOpaque && parsed.rules.some(isOwnRule);
}

interface SieveEditorModalProps {
  content: string;
  onSave: (content: string) => void;
  onClose: () => void;
  onValidate: (content: string) => Promise<{ isValid: boolean; errors?: string[] }>;
}

export function SieveEditorModal({
  content,
  onSave,
  onClose,
  onValidate,
}: SieveEditorModalProps) {
  const t = useTranslations("settings.filters.sieve_editor");
  const tSettings = useTranslations("settings");
  const [script, setScript] = useState(content);
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{
    isValid: boolean;
    errors?: string[];
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dirty = script !== content;
  const { confirmDiscard, discardDialog } = useDiscardChanges();
  // Escape, the X, Cancel: an edited script is only dropped when the user
  // says so; a click outside is ignored while it is edited.
  const requestClose = useCallback(async () => {
    if (await confirmDiscard(dirty)) onClose();
  }, [confirmDiscard, dirty, onClose]);

  const lineCount = script.split("\n").length;

  const handleValidate = useCallback(async () => {
    setIsValidating(true);
    setValidationResult(null);
    try {
      const result = await onValidate(script);
      setValidationResult(result);
    } catch {
      setValidationResult({ isValid: false, errors: [t("validation_failed")] });
    } finally {
      setIsValidating(false);
    }
  }, [script, onValidate, t]);

  // The visual rules only go away when the saved script no longer carries
  // them in a form the builder reads; only then does Save ask, once.
  const startsWithVisualRules = useMemo(() => hasVisualRules(content), [content]);
  const { dialogProps: overwriteProps, confirm: confirmOverwrite } = useConfirmDialog();
  const handleSave = useCallback(async () => {
    if (startsWithVisualRules && !hasVisualRules(script)) {
      const ok = await confirmOverwrite({
        title: t("overwrite_title"),
        message: t("overwrite_message"),
        confirmText: t("save"),
        cancelText: tSettings("keep_editing"),
        variant: "destructive",
      });
      if (!ok) return;
    }
    onSave(script);
  }, [startsWithVisualRules, script, confirmOverwrite, t, tSettings, onSave]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const textarea = e.currentTarget;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      setScript(script.substring(0, start) + "  " + script.substring(end));
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      });
    }
  };

  return (
    <>
    <Dialog
      isOpen
      onClose={() => void requestClose()}
      dirty={dirty}
      title={t("title")}
      size="lg"
      className="max-w-4xl max-h-[90vh]"
      bodyClassName="flex flex-col"
      initialFocus={textareaRef}
      footer={
        <>
          <Button
            variant="outline"
            onClick={handleValidate}
            loading={isValidating}
            disabled={isValidating || !script.trim()}
            className="me-auto"
          >
            {isValidating ? t("validating") : t("validate")}
          </Button>
          <Button variant="outline" onClick={() => void requestClose()}>
            {t("cancel")}
          </Button>
          <Button onClick={() => void handleSave()} disabled={!script.trim()}>
            {t("save")}
          </Button>
        </>
      }
    >
        <div className="pt-4 flex-1 min-h-0 flex flex-col space-y-4">
          <Banner variant="warning" layout="callout">{t("warning")}</Banner>

          <div className="flex-1 min-h-[16rem] h-[50vh] flex gap-1 overflow-hidden">
            <div
              className="w-10 flex-shrink-0 py-[9px] text-end pe-2 select-none overflow-hidden"
              aria-hidden="true"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <Text as="div" key={i} size="xs" tone="muted" mono numeric className="leading-[1.5rem]">
                  {i + 1}
                </Text>
              ))}
            </div>
            <Textarea
              ref={textareaRef}
              value={script}
              onChange={(e) => {
                setScript(e.target.value);
                setValidationResult(null);
              }}
              onKeyDown={handleKeyDown}
              className="xs-text flex-1 h-full py-2 resize-none leading-[1.5rem]"
              data-mono=""
              spellCheck={false}
              aria-label={t("script_content")}
            />
          </div>

          {validationResult && (
            validationResult.isValid ? (
              <Banner variant="success" layout="callout" role="status">{t("valid")}</Banner>
            ) : (
              <Banner variant="danger" layout="callout" role="alert" title={t("invalid")}>
                {validationResult.errors?.map((err, i) => (
                  <Text as="p" key={i} size="xs" mono className="mt-1">
                    {err}
                  </Text>
                ))}
              </Banner>
            )
          )}
        </div>

    </Dialog>
    {discardDialog}
    <ConfirmDialog {...overwriteProps} />
    </>
  );
}
