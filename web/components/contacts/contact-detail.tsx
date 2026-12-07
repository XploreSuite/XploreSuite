"use client";

import { useEffect, useRef, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { contactDateParts, formatContactDate } from "@/lib/contact-dates";
import { Mail, Phone, Building, MapPin, StickyNote, Pencil, BookUser, Copy, Send, Globe, Cake, KeyRound, Users, Briefcase, Heart, Languages, Calendar, UserCircle, MoreVertical, Printer, X, type AppIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { MailtoLink } from "@/components/ui/mailto-link";
import { Button } from "@/components/ui/button";
import { DividedList } from "@/components/ui/divided-list";
import { IconButton } from "@/components/ui/icon-button";
import { Text } from "@/components/ui/text";
import { Tag } from "@/components/ui/status-pill";
import { Badge, BadgeButton } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { formatAddressLines } from "@/lib/address-format";
import type { ContactCard, AnniversaryDate } from "@/lib/jmap/types";
import { getContactDisplayName, getContactPrimaryEmail, getContactPhotoRef, useContactStore } from "@/stores/contact-store";
import { findRelatedContact, looksLikeCardUid } from "@/lib/contact-related";
import { ContactActivity } from "./contact-activity";
import { toast } from "@/stores/toast-store";
import { useSettingsStore } from "@/stores/settings-store";
import { ContactContextMenu } from "./contact-context-menu";
import { useContextMenu } from "@/hooks/use-context-menu";
import { ToolbarButton } from "@/components/ui/toolbar";
import { usePluginSlotOffers } from "@/hooks/use-plugin-slot-offers";
import { PluginSlot } from "@/components/plugins/plugin-slot";
import { contactHooks } from "@/lib/plugin-hooks";
import { contactToView } from "@/lib/plugin-projection";
import { gateLinkClick } from "@/lib/plugin-hook-result";
import { contactKeywordNames } from "@/lib/contacts/keywords";
import { groupsOfContact } from "@/lib/contacts/merge";

interface ContactDetailProps {
  contact: ContactCard | null;
  onEdit: () => void;
  onDelete: () => void;
  onAddToGroup?: () => void;
  /** "Merge with…" in the ⋮. */
  onMergeWith?: () => void;
  /** Move to another address book; undefined where there is none to move to. */
  onMoveTo?: () => void;
  /** Compose an email to this contact in the app (no OS mailto handoff). */
  onCompose?: () => void;
  /** Print the contact on a sheet of its own. */
  onPrint?: () => void;
  /** Show another contact: a related contact's name leads to its card. */
  onOpenContact?: (contactId: string) => void;
  /** Show a group the contact is in, as its name in the sidebar does. */
  onOpenGroup?: (groupId: string) => void;
  /** Take an entry out of Related Contacts; offered for one that names no card. */
  onRemoveRelated?: (key: string) => void;
  isMobile?: boolean;
  className?: string;
  /** In an address book shared read-only: no Edit, Move or Delete. */
  readOnly?: boolean;
}

// Contexts and phone features the contact form offers, shown with the same
// labels here. Anything else (custom vCard types) is shown as stored. The
// standard's "private" reads "Home" and "voice" reads "Phone" (#pim-19).
const CONTEXT_LABEL_KEYS: Record<string, string> = {
  work: "form.context_work",
  private: "ux_pim_contact.context_private",
};

const PHONE_FEATURE_LABEL_KEYS: Record<string, string> = {
  voice: "ux_pim_contact.phone_voice",
  cell: "form.phone_cell",
  mobile: "form.phone_cell",
  fax: "form.phone_fax",
  pager: "form.phone_pager",
  video: "form.phone_video",
  text: "form.phone_text",
};

function formatPhoneFeatures(features: Record<string, boolean> | undefined, label: (key: string) => string): string {
  if (!features) return "";
  return Object.keys(features).filter(k => features[k]).map(label).join(", ");
}

function getCompletedYears(dateInput: AnniversaryDate): number | null {
  const { year, month, day } = contactDateParts(dateInput);
  if (!year) return null;
  const now = new Date();
  let years = now.getFullYear() - year;
  const m = month ?? 1;
  const d = day ?? 1;
  const nowM = now.getMonth() + 1;
  const nowD = now.getDate();
  if (nowM < m || (nowM === m && nowD < d)) years -= 1;
  if (years < 0) return null;
  return years;
}


export function ContactDetail({ contact, onEdit, onDelete, onAddToGroup, onMergeWith, onMoveTo, onCompose, onPrint, onOpenContact, onOpenGroup, onRemoveRelated, isMobile, className, readOnly = false }: ContactDetailProps) {
  // Related contacts are stored by uid and shown by name (#1578).
  const loadedContacts = useContactStore((s) => s.contacts);
  // Until the list is in, a uid no loaded card has may still be a contact.
  const relatedResolvable = useContactStore((s) => s.contactsLoaded || !s.supportsSync);
  const t = useTranslations("contacts");
  const tRoot = useTranslations();
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const dateLocale = useSettingsStore((s) => s.dateLocale);
  // The ⋮ shows the contact's menu, the one right-click shows in the list (R6).
  const moreMenu = useContextMenu<ContactCard>();
  const label = (labelKey: string) => (labelKey.startsWith("ux_pim_contact.") ? tRoot(labelKey) : t(labelKey));
  const contextLabel = (key: string) => (CONTEXT_LABEL_KEYS[key] ? label(CONTEXT_LABEL_KEYS[key]) : key);
  const featureLabel = (key: string) => (PHONE_FEATURE_LABEL_KEYS[key] ? label(PHONE_FEATURE_LABEL_KEYS[key]) : key);

  const cryptoKeys = contact?.cryptoKeys ? Object.values(contact.cryptoKeys) : [];
  const hasCryptoKeysSlotOffers = usePluginSlotOffers('contact-cryptokeys').length > 0;
  const pluginContactProps = useMemo(() => (contact ? { contact: contactToView(contact) } : null), [contact]);

  // Tell plugins once per contact shown here, not on every edit of that card.
  const latestContact = useRef(contact);
  useEffect(() => { latestContact.current = contact; });
  const openedId = contact?.id;
  useEffect(() => {
    const opened = latestContact.current;
    if (!openedId || !opened) return;
    void contactHooks.onContactOpen.emit(contactToView(opened));
  }, [openedId]);

  if (!contact) {
    return (
      <Text as="div" tone="muted" className={cn("relative flex flex-col items-center justify-center h-full", className)}>
        {/* The window's controls lie over this end, and its empty top is something to drag by. */}
        <div aria-hidden="true" data-window-top-row="" className="absolute inset-x-0 top-0 h-14" />
        <BookUser className="w-16 h-16 mb-4 opacity-20" />
        <Text as="p" size="sm">{t("detail.no_contact_selected")}</Text>
      </Text>
    );
  }

  const name = getContactDisplayName(contact);
  const email = getContactPrimaryEmail(contact);
  const photo = getContactPhotoRef(contact) ?? null;
  const phone = contact.phones ? Object.values(contact.phones)[0]?.number : undefined;

  const emails = contact.emails ? Object.values(contact.emails) : [];
  const phones = contact.phones ? Object.values(contact.phones) : [];
  const orgs = contact.organizations ? Object.values(contact.organizations) : [];
  const addresses = contact.addresses ? Object.values(contact.addresses) : [];
  const notes = contact.notes ? Object.values(contact.notes) : [];
  const titles = contact.titles ? Object.values(contact.titles) : [];
  const jobTitles = titles.filter(t => t.kind !== "role");
  const onlineServices = contact.onlineServices ? Object.values(contact.onlineServices) : [];
  const anniversaries = contact.anniversaries ? Object.values(contact.anniversaries) : [];
  const keywords = contactKeywordNames(contact.keywords);
  const memberOf = contact.kind === "group" ? [] : groupsOfContact(loadedContacts.filter((c) => c.kind === "group"), contact)
    .sort((a, b) => getContactDisplayName(a).localeCompare(getContactDisplayName(b), locale));

  const relatedTo = contact.relatedTo ? Object.entries(contact.relatedTo) : [];
  const preferredLanguages = contact.preferredLanguages ? Object.values(contact.preferredLanguages) : [];
  const personalInfo = contact.personalInfo ? Object.values(contact.personalInfo) : [];
  const nicknames = contact.nicknames ? Object.values(contact.nicknames) : [];

  const hasNickname = nicknames.length > 0;
  const titleLine = jobTitles.length > 0 ? jobTitles.map(t => t.name).join(", ") : undefined;
  // On an organization card the org name is already the heading; don't repeat it.
  const orgName = orgs[0]?.name;
  const subtitleParts = [titleLine, orgName === name ? undefined : orgName].filter(Boolean) as string[];
  const hasContactDetails = emails.length > 0 || phones.length > 0 || addresses.length > 0 || onlineServices.length > 0;
  const hasWork = titles.length > 0 || orgs.length > 0;
  const hasGender = !!(contact.speakToAs && (contact.speakToAs.grammaticalGender || contact.speakToAs.pronouns));
  const hasPersonal = anniversaries.length > 0 || personalInfo.length > 0 || hasGender || preferredLanguages.length > 0;

  return (
    <div className={cn("flex flex-col h-full overflow-y-auto", className)}>
      <div data-window-top-row="" className={isMobile ? "px-4 py-4" : "px-6 py-6"}>
        <div className={cn("flex gap-4", isMobile ? "flex-col" : "flex-wrap items-start justify-between")}>
          <div className={cn("flex items-center gap-4 min-w-0 flex-1", !isMobile && "basis-60")}>
            <Avatar name={name} email={email} contactPhoto={photo} size={isMobile ? "md" : "lg"} />
            <div className="min-w-0 flex-1">
              {/* A long name takes two lines, then ends in "…" with the whole name on hover. */}
              <h2 title={name || undefined} className="xs-heading line-clamp-2 break-words" data-level={isMobile ? "3" : "2"}>{name || "-"}</h2>
              {hasNickname && (
                <Text as="p" size="sm" tone="muted" truncate>&ldquo;{nicknames.map(n => n.name).join(", ")}&rdquo;</Text>
              )}
              {subtitleParts.length > 0 && (
                <Text as="p" size="sm" tone="muted" truncate>{subtitleParts.join(" · ")}</Text>
              )}
            </div>
          </div>
          {/* May not grow past the pane: in a narrow one the buttons at the end were pushed out of reach. */}
          <div className="flex items-center gap-1.5 max-w-full flex-wrap">
            {email && onCompose && (
              <Button variant="outline" size="xs" onClick={onCompose} className="gap-1.5 touch-manipulation">
                <Send />
                {t("detail.compose_email")}
              </Button>
            )}
            {phone && (
              <Button asChild variant="outline" size="xs">
                <a href={`tel:${phone}`} className="touch-manipulation">
                  <Phone className="xs-ic" />
                  {t("context_menu.call")}
                </a>
              </Button>
            )}
            {/* A phone's row has no room for this label: the ⋮ fell onto a line of its own. */}
            {readOnly ? null : isMobile ? (
              <ToolbarButton label={t("form.edit_title")} onClick={onEdit} className="touch-manipulation">
                <Pencil />
              </ToolbarButton>
            ) : (
              <Button variant="outline" size="xs" onClick={onEdit} className="gap-1.5 touch-manipulation">
                <Pencil />
                {t("form.edit_title")}
              </Button>
            )}
            {/* On a phone it stays in the ⋮, which has Print too. */}
            {onPrint && !isMobile && (
              <ToolbarButton label={tCommon("print")} onClick={onPrint} className="touch-manipulation">
                <Printer />
              </ToolbarButton>
            )}
            <ToolbarButton
              label={t("detail.more_actions")}
              aria-haspopup="menu"
              aria-expanded={moreMenu.contextMenu.isOpen}
              active={moreMenu.contextMenu.isOpen}
              onClick={(e) => moreMenu.openContextMenuFrom(e.currentTarget, contact, "end")}
              className="touch-manipulation"
            >
              <MoreVertical />
            </ToolbarButton>
            {moreMenu.contextMenu.data && (
              <ContactContextMenu
                contact={moreMenu.contextMenu.data}
                position={moreMenu.contextMenu.position}
                isOpen={moreMenu.contextMenu.isOpen}
                onClose={moreMenu.closeContextMenu}
                menuRef={moreMenu.menuRef}
                inDetail
                readOnly={readOnly}
                onCompose={onCompose}
                onDelete={onDelete}
                onAddToGroup={onAddToGroup}
                onMergeWith={onMergeWith}
                onMoveTo={onMoveTo}
              />
            )}
          </div>
        </div>
      </div>
      <Separator />

      {/* Hairlines between the sections, no frame (DividedList bare). The inset is on a wrapper:
          the library's .xs-divided sets padding: 0 outside the utility layer, so px-* on it loses. */}
      <div className={isMobile ? "px-4" : "px-6"} data-testid="contact-sections-inset">
      <DividedList as="div" bare>
        {hasContactDetails && (
          <Section title={t("detail.section_contact")}>
            <div className="space-y-3">
              {emails.map((e, i) => (
                <FieldRow key={`em${i}`} icon={Mail} label={e.label || formatContexts(e.contexts, contextLabel) || t("detail.email_default_label")}>
                  <div className="flex items-center gap-2 group">
                    <Text size="sm" className="break-all">
                      <MailtoLink to={e.address} className="xs-link">
                        {e.address}
                      </MailtoLink>
                    </Text>
                    <RowActions>
                      {/* The library icon button's look on a link (styles/actions.css .xs-icon-btn). */}
                      <MailtoLink
                        to={e.address}
                        className="xs-icon-btn touch-manipulation"
                        data-size="sm"
                        data-tone="muted"
                        title={t("detail.compose_email")}
                        aria-label={t("detail.compose_email")}
                      >
                        <Send className="xs-ic" aria-hidden="true" />
                      </MailtoLink>
                      <CopyButton value={e.address} label={t("detail.copy_email")} successMsg={t("detail.copied")} failMsg={t("detail.copy_failed")} />
                    </RowActions>
                  </div>
                </FieldRow>
              ))}

              {phones.map((p, i) => {
                const features = formatPhoneFeatures(p.features, featureLabel);
                const labelParts = [p.label, formatContexts(p.contexts, contextLabel), features].filter(Boolean) as string[];
                return (
                  <FieldRow key={`ph${i}`} icon={Phone} label={labelParts.length ? labelParts.join(" · ") : t("detail.phone_default_label")}>
                    <div className="flex items-center gap-2 group">
                      <Text size="sm">
                        <a href={`tel:${p.number}`} className="xs-link">
                          {p.number}
                        </a>
                      </Text>
                      <RowActions>
                        <CopyButton value={p.number} label={t("detail.copy_phone")} successMsg={t("detail.copied")} failMsg={t("detail.copy_failed")} />
                      </RowActions>
                    </div>
                  </FieldRow>
                );
              })}

              {addresses.map((a, i) => {
                // One line per part, in the order of the address's country:
                // "Hauptstraße 1" / "10000 Berlin" / "Germany".
                const lines = formatAddressLines(a, locale);
                return (
                  <FieldRow key={`ad${i}`} icon={MapPin} label={formatContexts(a.contexts, contextLabel) || t("detail.address_default_label")}>
                    <Text as="div" size="sm" className="space-y-0.5" data-testid="contact-address">
                      {lines.map((line, idx) => (
                        <div key={idx} data-address-line="">{line}</div>
                      ))}
                      {a.timeZone && (
                        <Text as="div" size="xs" tone="muted">{t("detail.timezone")}: {a.timeZone}</Text>
                      )}
                    </Text>
                  </FieldRow>
                );
              })}

              {onlineServices.map((svc, i) => (
                <FieldRow
                  key={`os${i}`}
                  icon={Globe}
                  label={[svc.service, formatContexts(svc.contexts, contextLabel)].filter(Boolean).join(" · ") || t("detail.online_service_default_label")}
                >
                  <div className="flex items-center gap-2 group">
                    {typeof svc.uri === 'string' && svc.uri.startsWith("http") ? (
                      <Text size="sm" className="break-all">
                        <a href={svc.uri} target="_blank" rel="noopener noreferrer" onClick={gateLinkClick} onAuxClick={gateLinkClick} className="xs-link">
                          {svc.user || svc.uri}
                        </a>
                      </Text>
                    ) : (
                      <Text size="sm" className="break-all">{svc.user || String(svc.uri ?? '')}</Text>
                    )}
                    <RowActions>
                      <CopyButton value={svc.user || svc.uri} label={t("detail.copy_url")} successMsg={t("detail.copied")} failMsg={t("detail.copy_failed")} />
                    </RowActions>
                  </div>
                </FieldRow>
              ))}
            </div>
          </Section>
        )}

        {hasWork && (
          <Section title={t("detail.section_work")}>
            <div className="space-y-3">
              {orgs.map((o, i) => (
                <FieldRow key={`org${i}`} icon={Building} label={t("detail.organization_label")}>
                  <Text as="div" size="sm">
                    {o.name}
                    {o.units && o.units.length > 0 && (
                      <Text tone="muted"> · {o.units.map(u => u.name).join(", ")}</Text>
                    )}
                  </Text>
                </FieldRow>
              ))}
              {titles.map((tl, i) => (
                <FieldRow
                  key={`tl${i}`}
                  icon={Briefcase}
                  label={tl.kind === "role" ? t("detail.role_label") : t("detail.title_label")}
                >
                  <Text as="div" size="sm">{tl.name}</Text>
                </FieldRow>
              ))}
            </div>
          </Section>
        )}

        {hasPersonal && (
          <Section title={t("detail.section_personal")}>
            <div className="space-y-3">
              {anniversaries.map((ann, i) => {
                const years = getCompletedYears(ann.date);
                const suffixKey = ann.kind === "birth" ? "detail.age_years" : "detail.years_since";
                return (
                  <FieldRow key={`an${i}`} icon={Cake} label={t(`detail.anniversary_${ann.kind}`)}>
                    <Text as="div" size="sm">
                      {formatContactDate(ann.date, locale, dateLocale)}
                      {years !== null && (
                        <Text tone="muted"> · {t(suffixKey, { count: years })}</Text>
                      )}
                    </Text>
                  </FieldRow>
                );
              })}
              {hasGender && (
                <FieldRow icon={UserCircle} label={t("detail.gender")}>
                  <Text as="div" size="sm">
                    {contact.speakToAs?.grammaticalGender && (
                      <span>{t(`detail.gender_${contact.speakToAs.grammaticalGender}`, { defaultValue: contact.speakToAs.grammaticalGender })}</span>
                    )}
                    {contact.speakToAs?.pronouns && (() => {
                      const firstPronoun = Object.values(contact.speakToAs!.pronouns!)[0]?.pronouns;
                      return firstPronoun ? (
                        <Text tone="muted">{contact.speakToAs!.grammaticalGender ? " · " : ""}{firstPronoun}</Text>
                      ) : null;
                    })()}
                  </Text>
                </FieldRow>
              )}
              {preferredLanguages.map((lang, i) => (
                <FieldRow
                  key={`lg${i}`}
                  icon={Languages}
                  label={formatContexts(lang.contexts, contextLabel) || t("detail.language_label")}
                >
                  <Text as="div" size="sm">{lang.language}</Text>
                </FieldRow>
              ))}
              {personalInfo.map((pi, i) => (
                <FieldRow
                  key={`pi${i}`}
                  icon={Heart}
                  label={`${t(`detail.personal_${pi.kind}`)}${pi.level ? ` · ${pi.level}` : ""}`}
                >
                  <Text as="div" size="sm">{pi.value}</Text>
                </FieldRow>
              ))}
            </div>
          </Section>
        )}

        {keywords.length > 0 && (
          <Section title={t("detail.categories")}>
            <div className="flex flex-wrap gap-1.5">
              {keywords.map((kw, i) => (
                <Tag key={i}>{kw}</Tag>
              ))}
            </div>
          </Section>
        )}

        {/* The groups the contact is in; each opens the group (#1881). */}
        {memberOf.length > 0 && (
          <Section title={t("detail.groups")}>
            <div className="flex flex-wrap gap-1.5">
              {memberOf.map((group) => {
                const groupName = getContactDisplayName(group);
                return onOpenGroup ? (
                  <BadgeButton
                    key={group.id}
                    variant="secondary"
                    onClick={() => onOpenGroup(group.id)}
                    className="touch-manipulation"
                  >
                    <Users className="xs-ic" data-size="xs" aria-hidden="true" />
                    {groupName}
                  </BadgeButton>
                ) : (
                  <Badge key={group.id} variant="secondary">
                    <Users className="xs-ic" data-size="xs" aria-hidden="true" />
                    {groupName}
                  </Badge>
                );
              })}
            </div>
          </Section>
        )}

        {relatedTo.length > 0 && (
          <Section title={t("detail.related_contacts")}>
            <div className="space-y-2">
              {relatedTo.map(([uri, rel], i) => {
                const relType = rel.relation ? Object.keys(rel.relation).find(k => rel.relation![k]) : undefined;
                // The key is the related card's uid. A value no card has (a
                // name, a URL from an import) is shown as stored; a uid no
                // card has (a deleted contact, #1707) as "Unknown contact".
                const related = findRelatedContact(uri, contact, loadedContacts);
                const relatedName = related ? getContactDisplayName(related) : "";
                const unknown = !related && relatedResolvable && looksLikeCardUid(uri);
                return (
                  <FieldRow key={`rel${i}`} icon={Users} label={relType || t("detail.related_default_label")}>
                    {unknown ? (
                      <div className="flex items-center gap-2 group">
                        <Text size="sm" tone="muted" title={uri}>{t("detail.related_unknown")}</Text>
                        {onRemoveRelated && !readOnly && (
                          <RowActions>
                            <IconButton
                              label={t("detail.related_remove")}
                              tone="muted"
                              onClick={() => onRemoveRelated(uri)}
                              className="touch-manipulation"
                            >
                              <X className="xs-ic" aria-hidden="true" />
                            </IconButton>
                          </RowActions>
                        )}
                      </div>
                    ) : related && relatedName && onOpenContact ? (
                      <Button variant="link" onClick={() => onOpenContact(related.id)}>
                        {/* The button keeps to one line; its label wraps (a long name in a narrow pane). */}
                        <Text size="sm" className="whitespace-normal break-words text-start">{relatedName}</Text>
                      </Button>
                    ) : (
                      <Text as="div" size="sm" className={relatedName ? "break-words" : "break-all"}>{relatedName || uri}</Text>
                    )}
                  </FieldRow>
                );
              })}
            </div>
          </Section>
        )}

        {cryptoKeys.length > 0 && (
          <Section title={t("detail.crypto_keys")}>
            <div className="space-y-3">

             {hasCryptoKeysSlotOffers && (
              <PluginSlot name="contact-cryptokeys" extraProps={{ cryptoKeys }} />
              )}

              {!hasCryptoKeysSlotOffers &&cryptoKeys.map((key, i) => (
                <Card key={i} ground="sunken" className="p-3 space-y-1">
                  <Text as="div" size="sm" className="flex items-start gap-2 break-all">
                    <KeyRound className="xs-ic mt-0.5 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
                    {typeof key.uri === 'string' && key.uri.startsWith("http") ? (
                      <a href={key.uri} target="_blank" rel="noopener noreferrer" onClick={gateLinkClick} onAuxClick={gateLinkClick} className="xs-link">
                        {key.uri}
                      </a>
                    ) : (
                      <Text tone="muted">{typeof key.uri === 'string' ? `${key.uri.substring(0, 80)}${key.uri.length > 80 ? "…" : ""}` : String(key.uri ?? '')}</Text>
                    )}
                  </Text>
                </Card>
              ))}
            </div>
          </Section>
        )}

        {(contact.calendarUri || contact.schedulingUri || contact.freeBusyUri) && (
          <Section title={t("detail.calendar")}>
            <div className="space-y-3">
              {contact.calendarUri && (
                <FieldRow icon={Calendar} label={t("detail.calendar_uri")}>
                  <Text size="sm" className="break-all">
                    <a href={contact.calendarUri} target="_blank" rel="noopener noreferrer" onClick={gateLinkClick} onAuxClick={gateLinkClick} className="xs-link">
                      {contact.calendarUri}
                    </a>
                  </Text>
                </FieldRow>
              )}
              {contact.schedulingUri && (
                <FieldRow icon={Calendar} label={t("detail.scheduling_uri")}>
                  <Text size="sm" className="break-all">
                    <a href={contact.schedulingUri} target="_blank" rel="noopener noreferrer" onClick={gateLinkClick} onAuxClick={gateLinkClick} className="xs-link">
                      {contact.schedulingUri}
                    </a>
                  </Text>
                </FieldRow>
              )}
              {contact.freeBusyUri && (
                <FieldRow icon={Calendar} label={t("detail.freebusy_uri")}>
                  <Text size="sm" className="break-all">
                    <a href={contact.freeBusyUri} target="_blank" rel="noopener noreferrer" onClick={gateLinkClick} onAuxClick={gateLinkClick} className="xs-link">
                      {contact.freeBusyUri}
                    </a>
                  </Text>
                </FieldRow>
              )}
            </div>
          </Section>
        )}

        {notes.length > 0 && (
          <Section title={t("detail.notes")}>
            <div className="flex items-start gap-3">
              <StickyNote className="xs-ic mt-1 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
              <Text as="div" size="sm" className="space-y-2 flex-1 min-w-0">
                {notes.map((n, i) => (
                  <p key={i} className="whitespace-pre-wrap">{n.note}</p>
                ))}
              </Text>
            </div>
          </Section>
        )}

        {pluginContactProps && (
          <PluginSlot name="contact-detail-section" className="w-full py-6" extraProps={pluginContactProps} />
        )}

        <ContactActivity contact={contact} />

        {(contact.created || contact.updated) && (
          <Text as="div" size="xs" tone="muted" className="py-4 space-y-1">
            {contact.created && <div>{t("detail.created")}: {formatContactDate(contact.created, locale, dateLocale)}</div>}
            {contact.updated && <div>{t("detail.updated")}: {formatContactDate(contact.updated, locale, dateLocale)}</div>}
          </Text>
        )}
      </DividedList>
      </div>
    </div>
  );
}

function formatContexts(contexts: Record<string, boolean> | undefined, label: (key: string) => string): string {
  if (!contexts) return "";
  return Object.keys(contexts).filter(k => contexts[k]).map(label).join(", ");
}

export function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("py-6", className)}>
      <Text as="h3" size="xs" weight="semibold" tone="muted" className="mb-3">{title}</Text>
      {children}
    </section>
  );
}

function FieldRow({ icon: Icon, label, children }: { icon: AppIcon; label?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="xs-ic mt-1 flex-shrink-0" data-size="sm" data-tone="muted" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {label && <Text as="div" size="xs" tone="muted" className="mb-0.5">{label}</Text>}
        {children}
      </div>
    </div>
  );
}

function RowActions({ children }: { children: React.ReactNode }) {
  // Shown on hover, while the keyboard is in the row and always on touch
  // screens, which have no hover (WCAG 2.1.1, 2.4.7).
  return (
    <div data-row-actions className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
      {children}
    </div>
  );
}

function CopyButton({ value, label, successMsg, failMsg, className }: { value: string; label: string; successMsg: string; failMsg: string; className?: string }) {
  return (
    <IconButton
      label={label}
      tone="muted"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success(successMsg);
        } catch {
          toast.error(failMsg);
        }
      }}
      className={cn("touch-manipulation", className)}
    >
      <Copy className="xs-ic" aria-hidden="true" />
    </IconButton>
  );
}
