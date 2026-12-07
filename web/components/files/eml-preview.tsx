"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Paperclip, Download } from "@/components/icons";
import { saveBlobAs } from "@/lib/download-guard";
import { emailIframeCsp, sanitizeEmailBodyForIframe, sanitizeEmailHtml } from "@/lib/email-sanitization";
import { turnOffLinks, type LinksOffText } from "@/lib/phishing-links";
import { formatDateTime } from "@/lib/utils";
import { stripBidiControls } from "@/lib/bidi";
import { isFilePreviewable } from "@/lib/file-preview";
import { useSettingsStore, type TimeFormat } from "@/stores/settings-store";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { AttachmentChipButton, ReaderSubject } from "@/components/ui/reader";
import type { MessagePrintFields } from "@/components/email/message-print";
import { useRemoteContentHeldBackAnywhere } from "@/hooks/use-third-party-mode";
import { useRemoteContentProxyBase } from "@/hooks/use-remote-content-proxy";
import { ROW_ITEM_ATTR, ROW_MORE_ATTR, useFirstRowLimit } from "@/hooks/use-first-row-limit";

// A parsed message/rfc822 (.eml), as produced by postal-mime. Only the fields
// this preview renders or prints are typed.
export type ParsedEml = {
  subject?: string;
  from?: { name?: string; address?: string };
  to?: Array<{ name?: string; address?: string }>;
  cc?: Array<{ name?: string; address?: string }>;
  date?: string;
  html?: string;
  text?: string;
  attachments?: Array<EmlAttachment>;
};

export type EmlAttachment = { filename?: string; mimeType?: string; content?: ArrayBuffer | Uint8Array };

function formatAddress(a?: { name?: string; address?: string }): string {
  if (!a) return "";
  if (a.name && a.address) return `${a.name} <${a.address}>`;
  return a.address || a.name || "";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Renders a .eml attachment like an email: header (from/to/subject/date) + the
// body, plus the message's own attachments. The body is sanitized with
// DOMPurify AND rendered in a fully-locked sandbox iframe (sandbox="" - no
// scripts, no same-origin), so a script-bearing .eml can never execute in our
// origin. Remote content is blocked unless the user allows it everywhere:
// there is no per-message "load" here. Parsing happens in the caller
// (FilePreviewModal); this is pure presentation. An attachment the preview
// can show - often another message: a certified-mail (PEC) envelope wraps the
// original, and a forwarded PEC wraps that envelope - opens through
// onOpenAttachment, with download beside it.
export function EmlPreview({ message, onOpenAttachment, linksOff, downloadsOff = false }: {
  message: ParsedEml;
  onOpenAttachment?: (attachment: EmlAttachment) => void;
  /** Attached to a message reported as phishing: links are off. */
  linksOff?: boolean;
  /** A device policy turned downloads off: attachments only preview. */
  downloadsOff?: boolean;
}) {
  const t = useTranslations("email_viewer");
  const tPhishing = useTranslations("phishing_report");
  // Always blocked with no third-party traffic (#903), while an
  // organisation locks "block" in any signed-in account (the attachment's
  // account isn't known here), and until the policy is known.
  const remoteBlockedByOrg = useRemoteContentHeldBackAnywhere();
  // The fully locked frame has no origin of its own, so it can't load
  // through this server: with remote content proxied (#1021) it stays off
  // here rather than coming from the sender.
  const remoteProxied = useRemoteContentProxyBase() !== null;
  const blockRemote = useSettingsStore((state) => state.externalContentPolicy) !== "allow" || remoteBlockedByOrg || remoteProxied;
  const tFiles = useTranslations("files");
  const timeFormat = useSettingsStore((state) => state.timeFormat);

  // dir="auto" on a wrapper we control lets the first strong character pick
  // the direction, matching the main viewer.
  const body = message.html
    ? `<div dir="auto">${linksOff
      ? turnOffLinks(sanitizeEmailBodyForIframe(message.html, blockRemote).html, { title: tPhishing("link_off"), note: tPhishing("link_off_note") })
      : sanitizeEmailBodyForIframe(message.html, blockRemote).html}</div>`
    : message.text
      ? `<div dir="auto" style="white-space:pre-wrap;word-break:break-word;margin:0;padding:8px">${escapeHtml(message.text)}</div>`
      : "";
  // The reader's font (.email-content), for a plain-text body and as the
  // default under an HTML one.
  const bodyStyle = `<style>body{margin:0;background:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:0.9375rem;line-height:1.6;color:#1a1a1a}</style>`;
  // The strict CSP is the network backstop for whatever the DOM walk misses.
  const bodyDoc = body
    ? `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${emailIframeCsp(blockRemote)}"><meta name="referrer" content="no-referrer">${bodyStyle}</head><body>${body}</body></html>`
    : "";

  // Every part is listed: this preview can't show cid: images in the body.
  const attachments = message.attachments ?? [];
  const [expanded, setExpanded] = useState(false);
  const row = useFirstRowLimit(attachments.length, !expanded);
  const limit = expanded ? null : row.limit;
  const shown = limit === null ? attachments : attachments.slice(0, limit);
  const hidden = limit === null ? [] : attachments.slice(limit);
  const rowItem = { [ROW_ITEM_ATTR]: "" };

  const downloadAttachment = (att: EmlAttachment) => {
    if (!att.content) return;
    // content is a real ArrayBuffer/Uint8Array at runtime; cast for the strict
    // BlobPart lib type (Uint8Array<ArrayBufferLike> vs ArrayBuffer).
    saveBlobAs(new Blob([att.content as BlobPart], { type: att.mimeType || "application/octet-stream" }), att.filename || "attachment", { kind: "attachment" });
  };

  return (
    // The library card (its surface, hairline and radius), over the preview's backdrop.
    <Card
      className="w-full max-w-3xl max-h-full self-start overflow-auto p-4"
      onClick={(e) => e.stopPropagation()}
    >
      <ReaderSubject>{message.subject || ""}</ReaderSubject>
      {/* The header lines over the reader band's hairline. */}
      <div className="xs-reader-band mt-2 pb-3" data-edge="bottom">
        <Text as="div" size="sm" tone="muted" className="space-y-0.5">
          {message.from && (
            <div><Text weight="medium" tone="default">{t("from")}: </Text><bdi>{formatAddress(message.from)}</bdi></div>
          )}
          {message.to && message.to.length > 0 && (
            <div><Text weight="medium" tone="default">{t("to")}: </Text><bdi>{message.to.map(formatAddress).join(", ")}</bdi></div>
          )}
          {message.date && (
            <div><Text weight="medium" tone="default">{t("date")}: </Text>{formatDateTime(message.date, timeFormat, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}</div>
          )}
        </Text>
      </div>
      {/* The message's own attachments, right under its header and above
          the body, on one line; the rest behind "Show N more". The mail
          reader's attachment chips. */}
      {attachments.length > 0 && (
        <div className="xs-reader-band py-3" data-edge="bottom" data-eml-attachments="">
          <Text as="div" size="xs" weight="medium" tone="muted" className="mb-2">{t("attachments")}</Text>
          <div ref={row.ref} className="flex flex-wrap items-center gap-2">
            {shown.map((att, i) => {
              const name = att.filename ? stripBidiControls(att.filename) : "attachment";
              const opens = !!onOpenAttachment && !!att.content && isFilePreviewable(att.filename, att.mimeType);
              if (!opens && downloadsOff) {
                return (
                  // Not openable and downloads are off: a chip in muted text (icon and name), no action.
                  <span key={i} {...rowItem} className="xs-att-chip">
                    <Paperclip className="xs-ic" data-tone="muted" aria-hidden="true" />
                    <Text tone="muted" truncate className="max-w-[200px]">{name}</Text>
                  </span>
                );
              }
              if (!opens) {
                return (
                  <AttachmentChipButton
                    key={i}
                    {...rowItem}
                    onClick={() => downloadAttachment(att)}
                    title={t("download")}
                  >
                    <Paperclip aria-hidden="true" />
                    <span className="max-w-[200px] truncate">{name}</span>
                    <Download aria-hidden="true" />
                  </AttachmentChipButton>
                );
              }
              return (
                <div key={i} {...rowItem} className="flex items-center gap-0.5">
                  <AttachmentChipButton
                    onClick={() => onOpenAttachment(att)}
                    title={tFiles("preview")}
                  >
                    <Paperclip aria-hidden="true" />
                    <span className="max-w-[200px] truncate">{name}</span>
                  </AttachmentChipButton>
                  {!downloadsOff && (
                    <IconButton
                      tone="muted"
                      onClick={() => downloadAttachment(att)}
                      title={t("download")}
                      label={`${t("download")} ${name}`}
                    >
                      <Download aria-hidden="true" />
                    </IconButton>
                  )}
                </div>
              );
            })}
            {hidden.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                {...{ [ROW_MORE_ATTR]: "" }}
                onClick={() => setExpanded(true)}
              >
                {t("attachments_show_more", { count: hidden.length })}
              </Button>
            )}
            {expanded && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExpanded(false)}
              >
                {t("attachments_show_fewer")}
              </Button>
            )}
          </div>
        </div>
      )}
      {bodyDoc && (
        // The body paints its own white page (body background in bodyStyle), as the reader's light canvas.
        <iframe
          title={message.subject || "email"}
          sandbox=""
          srcDoc={bodyDoc}
          className="w-full min-h-[55vh] mt-3"
        />
      )}
    </Card>
  );
}

/**
 * An attached message as it prints (printMessageInWindow): the header the
 * preview shows, Cc when there is one, the attachments' names, and the body
 * re-sanitized for a printout without iframe isolation, like the reader's
 * (message-print-fields.ts). Text fields are unescaped.
 */
export function emlPrintFields(message: ParsedEml, options: {
  /** What the preview's header calls a message without a subject. */
  fallbackSubject: string;
  unknownSender: string;
  timeFormat: TimeFormat;
  /** Attached to a message reported as phishing: its links are off. */
  linksOff?: LinksOffText;
}): MessagePrintFields {
  const html = message.html ? sanitizeEmailHtml(message.html) : null;
  const plain = html === null;
  const bodyHtml = html !== null
    ? (options.linksOff ? turnOffLinks(html, options.linksOff) : html)
    : escapeHtml(message.text ?? "");
  return {
    subject: message.subject?.trim() || options.fallbackSubject,
    sender: formatAddress(message.from) || options.unknownSender,
    to: (message.to ?? []).map(formatAddress).filter(Boolean).join(", "),
    cc: (message.cc ?? []).map(formatAddress).filter(Boolean).join(", "),
    date: message.date ? formatDateTime(message.date, options.timeFormat, { weekday: "short", year: "numeric", month: "short", day: "numeric" }) : "",
    attachments: (message.attachments ?? []).map((att) => (att.filename ? stripBidiControls(att.filename) : "attachment")).join(", "),
    bodyHtml,
    plain,
  };
}
