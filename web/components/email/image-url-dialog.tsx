"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";

/** Only a picture on the web: https, a host, and nothing that could run. */
export function pictureAddress(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" && url.hostname ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * A picture from a web address, for a signature (a logo). Signatures are capped at a
 * couple of kilobytes on the server, so the picture can't be uploaded into one: it stays
 * on the web and mail programs load it from there, as Gmail's signature editor does.
 */
export function ImageUrlDialog({ isOpen, onClose, onSubmit }: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (picture: { src: string; alt: string }) => void;
}) {
  const t = useTranslations("ux_p3_settings.picture");
  const tCommon = useTranslations("common");
  const id = useId();
  const [address, setAddress] = useState("");
  const [alt, setAlt] = useState("");
  const [touched, setTouched] = useState(false);
  const addressRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAddress("");
    setAlt("");
    setTouched(false);
  }, [isOpen]);

  const src = pictureAddress(address);
  const error = touched && address.trim() && !src ? t("invalid") : null;

  const submit = (event?: React.FormEvent) => {
    event?.preventDefault();
    setTouched(true);
    if (!src) return;
    try {
      onSubmit({ src, alt: alt.trim() });
    } finally {
      onClose();
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={t("title")}
      showClose={false}
      initialFocus={addressRef}
      onSubmit={submit}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" variant="default" disabled={!address.trim()}>
            {t("insert")}
          </Button>
        </>
      }
    >
      <div className="mt-4 space-y-3">
        <Field label={t("address")} hint={t("address_hint")} error={error || undefined}>
          <Input
            id={`${id}-src`}
            ref={addressRef}
            type="text"
            inputMode="url"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onBlur={() => setTouched(true)}
          />
        </Field>
        <Field label={t("description")}>
          <Input id={`${id}-alt`} type="text" value={alt} onChange={(e) => setAlt(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
