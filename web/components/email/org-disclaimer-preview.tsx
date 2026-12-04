"use client";

import { useDeferredValue, useMemo } from "react";
import { useTranslations } from "next-intl";
import type { Identity } from "@/lib/jmap/types";
import { sanitizeSignatureHtmlForDisplay } from "@/lib/email-sanitization";
import { getPlainTextSignature } from "@/lib/signature-utils";
import { htmlCarriesDisclaimer, textCarriesDisclaimer } from "@/lib/org/body-match";
import { useOrgDisclaimer } from "@/hooks/use-org-signature";
import { Text } from "@/components/ui/text";

/**
 * The admin's disclaimer under the composer's editor, read-only, with
 * "Added when you send". It is added by the send finaliser
 * (lib/org/outgoing.ts), so it is never part of the body or a draft. A body
 * that already ends with it (a message back from Undo) gets no second copy
 * on send, so the block isn't shown then either.
 */
export function OrgDisclaimerPreview({ sending, accountId, plainText, body = "" }: {
  sending: Pick<Identity, "name" | "email"> | null | undefined;
  /** The signed-in account the message goes out from; the active one when left out. */
  accountId?: string | null;
  plainText: boolean;
  /** The composer's body: HTML, or text in plain-text mode. */
  body?: string;
}) {
  const t = useTranslations("org_signature");
  const disclaimer = useOrgDisclaimer(sending, accountId);
  // Parsing the body on every keystroke isn't needed for a hint.
  const deferredBody = useDeferredValue(body);
  const carried = useMemo(
    () => !!disclaimer && !!deferredBody && (plainText
      ? textCarriesDisclaimer(deferredBody, disclaimer)
      : htmlCarriesDisclaimer(deferredBody, disclaimer)),
    [disclaimer, deferredBody, plainText],
  );
  if (!disclaimer || carried) return null;
  const html = !plainText && disclaimer.html ? sanitizeSignatureHtmlForDisplay(disclaimer.html) : "";
  return (
    <Text
      as="div"
      size="xs"
      tone="muted"
      className="mx-4 mb-3 border-t pt-2 break-words"
      data-testid="org-disclaimer-preview"
    >
      <Text as="p" weight="semibold" className="mb-1">{t("disclaimer_added_on_send")}</Text>
      {html ? (
        <div className="xs-prose max-w-none min-w-0" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <div className="whitespace-pre-wrap min-w-0">{getPlainTextSignature({ textSignature: disclaimer.text, htmlSignature: disclaimer.html })}</div>
      )}
    </Text>
  );
}
