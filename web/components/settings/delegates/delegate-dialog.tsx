"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DialogPanel } from "@/components/ui/dialog";
import { DividedList } from "@/components/ui/divided-list";
import { Input } from "@/components/ui/input";
import { PickerRow } from "@/components/ui/picker-row";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { Info } from "@/components/icons";
import { OrgLockedNote } from "@/components/settings/org-locked-note";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import type { Principal, PrincipalListing } from "@/lib/jmap/types";
import type { ShareChange, ShareChangeResult, ShareTarget } from "@/lib/jmap/share-batch";
import type { AccessLevel } from "@/lib/jmap/share-rights";
import {
  buildGrantChanges,
  DEFAULT_DELEGATE_SCOPE,
  failedChanges,
  scopeIsEmpty,
  type CollectionScope,
  type DelegateScope,
  type LevelChoice,
  type MailScope,
} from "@/lib/delegation/delegation";
import { principalDisplay } from "./principal-display";
import { ModalWindow } from "@/components/ui/dialog-surface";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Lookup =
  | { state: "idle" }
  | { state: "busy" }
  | { state: "notFound"; address: string }
  | { state: "directoryOff" }
  | { state: "self" }
  | { state: "failed" };

export interface DelegateDialogProps {
  client: IJMAPClient;
  targets: ShareTarget[];
  directory: PrincipalListing | null;
  /** The user's own principal ids, never offered. */
  ownIds: string[];
  /** The user's own addresses: typing one says "That's you". */
  ownEmails: string[];
  /** Ids that already have access to something. */
  existingIds: Set<string>;
  /** Set for "Change": the person, and what they have now. */
  initial?: { principal: Principal; scope: DelegateScope; level: LevelChoice };
  levels: AccessLevel[];
  /** The admin limited the rights (sharingRights). */
  levelsRestricted: boolean;
  /**
   * The server keeps "mark as read" and flags as one right on folders
   * (Stalwart 1.0), so read delegates can flag too; the read hint says so.
   */
  seenSetsKeywords?: boolean;
  onApplied: (principal: Principal, results: ShareChangeResult[]) => void;
  onClose: () => void;
}

/**
 * "Give access" and "Change": one person, what they get, and with which
 * rights, applied to every folder, calendar and address book in one batch.
 * Full screen on a phone.
 */
export function DelegateDialog({
  client, targets, directory, ownIds, ownEmails, existingIds, initial, levels, levelsRestricted, seenSetsKeywords, onApplied, onClose,
}: DelegateDialogProps) {
  const t = useTranslations("delegates");
  const tCommon = useTranslations("common");
  const titleId = useId();
  const changing = !!initial;

  const [principal, setPrincipal] = useState<Principal | null>(initial?.principal ?? null);
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" });
  const [scope, setScope] = useState<DelegateScope>(initial?.scope ?? DEFAULT_DELEGATE_SCOPE);
  const [level, setLevel] = useState<LevelChoice>(() => {
    const wanted = initial?.level ?? "read";
    return wanted === "keep" || levels.includes(wanted) ? wanted : levels[0];
  });
  // "Keep as it is" is offered where Change started with it, and stays offered.
  const keep = {
    mail: initial?.scope.mail === "keep",
    calendars: initial?.scope.calendars === "keep",
    addressBooks: initial?.scope.addressBooks === "keep",
    level: initial?.level === "keep",
  };
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState<ShareChangeResult[] | null>(null);

  const dialogRef = useFocusTrap({ isActive: true, onEscape: () => { if (!saving) onClose(); }, restoreFocus: true });
  // The trap focuses the first control, the close button; picking a person
  // starts in the search field. Declared after the trap, so it runs after it.
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const has = (kind: ShareTarget["kind"]) => targets.some((target) => target.kind === kind);
  const directoryOff = directory?.status === "restricted" && !!directory.directoryQueriesOff;

  const candidates = useMemo(() => {
    const own = new Set(ownIds);
    const q = query.trim().toLowerCase();
    return (directory?.principals ?? [])
      .filter((p) => !own.has(p.id))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.email?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q));
  }, [directory, ownIds, query]);

  const typedAddress = query.trim();
  const canLookUp = EMAIL_RE.test(typedAddress)
    && !candidates.some((p) => p.email?.toLowerCase() === typedAddress.toLowerCase());

  const lookUp = async () => {
    if (!canLookUp || lookup.state === "busy") return;
    if (ownEmails.some((email) => email.toLowerCase() === typedAddress.toLowerCase())) {
      setLookup({ state: "self" });
      return;
    }
    if (!client.findPrincipalByEmail) {
      setLookup({ state: "failed" });
      return;
    }
    setLookup({ state: "busy" });
    const found = await client.findPrincipalByEmail(typedAddress);
    if (found.principal && ownIds.includes(found.principal.id)) {
      setLookup({ state: "self" });
    } else if (found.principal) {
      setPrincipal(found.principal);
      setLookup({ state: "idle" });
    } else if (found.status === "forbidden") {
      setLookup({ state: "directoryOff" });
    } else if (found.status === "ok") {
      setLookup({ state: "notFound", address: typedAddress });
    } else {
      setLookup({ state: "failed" });
    }
  };

  const apply = async (changes: ShareChange[]) => {
    if (!principal || !client.applyShareChanges) return;
    setSaving(true);
    try {
      const results = await client.applyShareChanges(changes);
      const failed = failedChanges(results);
      onApplied(principal, results);
      if (failed.length === 0) onClose();
      else setFailures(failed);
    } finally {
      setSaving(false);
    }
  };

  const changes = useMemo(
    () => (principal ? buildGrantChanges(targets, principal.id, scope, level, { replace: changing }) : []),
    [targets, principal, scope, level, changing],
  );
  const nothingToDo = changing ? changes.length === 0 : scopeIsEmpty(scope);

  const submit = () => {
    if (!principal || nothingToDo) return;
    void apply(changes);
  };

  const retry = () => {
    if (failures) void apply(failures.map((f) => f.change));
  };

  if (typeof document === "undefined") return null;
  // Nothing closes the dialog while a change is being applied (Escape, the close X, an outside press).
  const close = () => { if (!saving) onClose(); };
  return createPortal(
    <ModalWindow>
      <div
        data-modal-backdrop="" className="xs-scrim fixed inset-0 max-sm:xs-below-bar z-[100000] flex items-stretch justify-center sm:items-center sm:p-4"
        onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
        // Keys typed here are the dialog's: the mail shortcuts behind it must not see them.
        onKeyDown={(e) => e.stopPropagation()}
        data-testid="delegate-dialog"
      >
        <DialogPanel
          ref={dialogRef}
          titleId={titleId}
          title={changing && principal ? t("dialog_title_change", { name: principalDisplay(principal).name }) : t("dialog_title_add")}
          closeLabel={tCommon("close")}
          onClose={close}
          closeDisabled={saving}
          size="full-on-phone"
          scrolling
          className="sm:max-w-lg sm:max-h-[85vh]"
          footer={failures ? (
            <>
              <Button variant="outline" onClick={onClose} disabled={saving}>{tCommon("close")}</Button>
              <Button onClick={retry} disabled={saving} loading={saving}>{t("retry")}</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={saving}>{tCommon("cancel")}</Button>
              <Button onClick={submit} disabled={saving || !principal || nothingToDo} loading={saving}>
                {changing ? t("apply_change") : t("apply_add")}
              </Button>
            </>
          )}
        >
          {failures ? (
            <div className="space-y-3" role="alert">
              <Text as="p" weight="medium">{t("partial_title")}</Text>
              <DividedList>
                {failures.map((f) => (
                  <li key={`${f.change.kind}:${f.change.id}`} className="px-3 py-2">
                    <Text weight="medium">{f.change.name}</Text>
                    <Text tone="muted"> · {t(`kind.${f.change.kind}`)}</Text>
                    {f.error && <Text as="div" size="xs" tone="muted">{f.error}</Text>}
                  </li>
                ))}
              </DividedList>
            </div>
          ) : (
            <div className="space-y-5">
              <Labelled label={t("person")}>
                {principal ? (
                  <Card>
                    <div className="flex items-center gap-3 px-3 py-2">
                      <Avatar name={principal.name} email={principal.email ?? undefined} size="sm" className="shrink-0" />
                      <PrincipalText principal={principal} />
                      {!changing && (
                        <Button variant="ghost" size="sm" onClick={() => { setPrincipal(null); setLookup({ state: "idle" }); }}>
                          {t("change_person")}
                        </Button>
                      )}
                    </div>
                  </Card>
                ) : (
                  <div className="space-y-2">
                    <Input
                      type="text"
                      value={query}
                      onChange={(e) => { setQuery(e.target.value); setLookup({ state: "idle" }); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void lookUp(); } }}
                      placeholder={t("search_placeholder")}
                      aria-label={t("person")}
                      ref={searchRef}
                    />
                    {directory === null ? (
                      <Text as="p" size="xs" tone="muted" className="flex items-center gap-2"><Spinner size="sm" />{t("loading")}</Text>
                    ) : (
                      <DividedList className="max-h-48 overflow-y-auto" aria-label={t("person")} data-testid="delegate-candidates">
                        {candidates.length === 0 && !canLookUp && (
                          <li className="px-3 py-2"><Text size="xs" tone="muted">{t("no_match")}</Text></li>
                        )}
                        {candidates.map((p) => {
                          const { name, detail } = principalDisplay(p);
                          return (
                            <li key={p.id}>
                              <PickerRow
                                role="button"
                                onClick={() => setPrincipal(p)}
                                icon={<Avatar name={p.name} email={p.email ?? undefined} size="sm" className="shrink-0" />}
                                hint={[detail, existingIds.has(p.id) ? t("has_access") : null].filter(Boolean).join(" · ") || undefined}
                              >
                                {name}
                                {p.type === "group" && <> <Badge variant="secondary">{t("group")}</Badge></>}
                              </PickerRow>
                            </li>
                          );
                        })}
                        {canLookUp && (
                          <li>
                            <PickerRow
                              role="button"
                              onClick={() => void lookUp()}
                              disabled={lookup.state === "busy"}
                              icon={lookup.state === "busy" ? <Spinner size="sm" /> : undefined}
                            >
                              {lookup.state === "busy" ? t("looking_up") : t("use_address", { address: typedAddress })}
                            </PickerRow>
                          </li>
                        )}
                      </DividedList>
                    )}
                    {lookup.state === "notFound" && <Text as="p" size="xs" tone="bad" role="status">{t("not_found", { address: lookup.address })}</Text>}
                    {lookup.state === "failed" && <Text as="p" size="xs" tone="bad" role="status">{t("lookup_failed")}</Text>}
                    {lookup.state === "self" && <Text as="p" size="xs" tone="bad" role="status">{t("is_you")}</Text>}
                    {(directoryOff || lookup.state === "directoryOff") && (
                      <Text as="p" size="xs" tone="muted" role="status" data-testid="delegate-directory-off">
                        {directoryOff ? `${t("known_only")} ` : ""}{t("directory_off_note")}
                      </Text>
                    )}
                    {directory?.status === "error" && <Text as="p" size="xs" tone="muted">{t("directory_failed")}</Text>}
                  </div>
                )}
              </Labelled>

              <fieldset className="space-y-3">
                <legend className="xs-label">{t("what")}</legend>
                {has("mailbox") && (
                  <Choice<MailScope>
                    label={t("mail")}
                    value={scope.mail}
                    onChange={(mail) => setScope({ ...scope, mail })}
                    options={[...keepOption<MailScope>(keep.mail, t("keep")), ["all", t("mail_all")], ["inbox", t("mail_inbox")], ["none", t("none")]]}
                  />
                )}
                {has("calendar") && (
                  <Choice<CollectionScope>
                    label={t("calendars")}
                    value={scope.calendars}
                    onChange={(calendars) => setScope({ ...scope, calendars })}
                    options={[...keepOption<CollectionScope>(keep.calendars, t("keep")), ["default", t("calendars_default")], ["all", t("calendars_all")], ["none", t("none")]]}
                  />
                )}
                {has("addressBook") && (
                  <Choice<CollectionScope>
                    label={t("address_books")}
                    value={scope.addressBooks}
                    onChange={(addressBooks) => setScope({ ...scope, addressBooks })}
                    options={[...keepOption<CollectionScope>(keep.addressBooks, t("keep")), ["default", t("address_books_default")], ["all", t("address_books_all")], ["none", t("none")]]}
                  />
                )}
                {!changing && scopeIsEmpty(scope) && <Text as="p" size="xs" tone="bad">{t("empty_scope")}</Text>}
                {changing && <Text as="p" size="xs" tone="muted">{t("change_note")}</Text>}
              </fieldset>

              <div className="space-y-2" data-testid="delegate-rights">
                <RadioGroup label={t("rights")} value={level} onValueChange={(next) => setLevel(next as LevelChoice)}>
                  {[...(keep.level ? ["keep" as const] : []), ...levels].map((option) => (
                    <Radio
                      key={option}
                      value={option}
                      label={t(`rights_${option}`)}
                      description={t(option === "read" && seenSetsKeywords ? "rights_read_hint_flags" : `rights_${option}_hint`)}
                    />
                  ))}
                </RadioGroup>
                {levelsRestricted && <OrgLockedNote />}
              </div>

              {changing && nothingToDo && <Text as="p" size="xs" tone="muted" role="status">{t("nothing_to_change")}</Text>}

              <Card ground="sunken">
                <Text as="p" size="xs" tone="muted" className="flex gap-2 px-3 py-2">
                  <Info className="xs-ic mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{t("send_note")}</span>
                </Text>
              </Card>
            </div>
          )}
        </DialogPanel>
      </div>
    </ModalWindow>,
    document.body,
  );
}

/** A label over a block that is not one control (the picked person, or the search and its list). */
function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="xs-label">{label}</div>
      {children}
    </div>
  );
}

function PrincipalText({ principal }: { principal: Principal }) {
  const t = useTranslations("delegates");
  const { name, detail } = principalDisplay(principal);
  return (
    <div className="min-w-0 flex-1">
      <div className="flex min-w-0 items-center gap-2">
        <Text weight="medium" truncate>{name}</Text>
        {principal.type === "group" && <Badge variant="secondary">{t("group")}</Badge>}
      </div>
      {detail && <Text as="div" size="xs" tone="muted" truncate>{detail}</Text>}
    </div>
  );
}

function keepOption<T extends string>(offered: boolean, label: string): [T, string][] {
  return offered ? [["keep" as T, label]] : [];
}

function Choice<T extends string>({ label, value, onChange, options }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: [T, string][];
}) {
  return (
    <RadioGroup label={label} value={value} onValueChange={(next) => onChange(next as T)} orientation="horizontal" variant="card">
      {options.map(([option, text]) => <Radio key={option} value={option} label={text} />)}
    </RadioGroup>
  );
}
