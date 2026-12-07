"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Pencil, Plus, Trash2, Users, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DividedList } from "@/components/ui/divided-list";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { TagBadge } from "@/components/email/tag-badge";
import { useAccountTags, useInboxRights, maySetSharedTags, TagScopeContext, clientForLogin, type TagScope } from "@/hooks/use-account-tags";
import { useRestriction } from "@/hooks/use-restriction";
import { MetadataTooLargeError } from "@/lib/jmap/bulwark-metadata";
import { chooseKeywordId, isKeywordNameTaken, MAX_KEYWORD_ID_LENGTH } from "@/lib/keyword-nesting";
import { MAX_SHARED_TAG_LABEL, groupAccountTags, knownSharedTagColor, type SharedTagChange } from "@/lib/shared-tags";
import { useAuthStore } from "@/stores/auth-store";
import { useEmailStore } from "@/stores/email-store";
import { useSettingsStore, type KeywordDefinition } from "@/stores/settings-store";
import { SharedTagsSaveDeferredError, saveSharedTags, sharedTagsKey, useSharedTagsStore } from "@/stores/shared-tags-store";
import { toast } from "@/stores/toast-store";
import { toUnicodeEmail } from "@/lib/idn";
import { KeywordColorPicker } from "./keyword-settings";
import { OrgLockedNote } from "./org-locked-note";
import { SettingsSection } from "./settings-section";

function SharedTagForm({
  initial,
  fixedId,
  taken,
  saving,
  onSave,
  onCancel,
}: {
  initial?: KeywordDefinition;
  /** The id stays: an existing tag or one found on messages. */
  fixedId?: string;
  /** The account's other tags, whose ids and names a new tag can't have. */
  taken: KeywordDefinition[];
  saving: boolean;
  /** `color` only when it was picked (or the tag is new), so a color this version doesn't know survives a rename. */
  onSave: (id: string, value: { label: string; color?: string }) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("shared_tags");
  const [label, setLabel] = useState(initial?.label ?? "");
  const [color, setColor] = useState(initial?.color ?? "blue");
  const [colorPicked, setColorPicked] = useState(false);
  const id = fixedId ?? chooseKeywordId(null, label, taken.map((tag) => tag.id));
  const duplicate = !fixedId && isKeywordNameTaken(taken, null, label);
  const tooLong = !fixedId && id.length > MAX_KEYWORD_ID_LENGTH;
  const [colorInvalid, setColorInvalid] = useState(false);
  const valid = label.trim().length > 0 && id.length > 0 && !duplicate && !tooLong && !colorInvalid;
  const keepsColor = !!initial && !colorPicked;
  const save = () => {
    if (valid && !saving) onSave(id, keepsColor ? { label: label.trim() } : { label: label.trim(), color });
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") save();
    if (e.key === "Escape") { e.stopPropagation(); onCancel(); }
  };

  return (
    <Card ground="sunken" className="space-y-3 p-3" data-testid="shared-tag-form">
      <Field label={t("name")} error={duplicate ? t("exists") : tooLong ? t("too_long") : undefined}>
        <Input
          id={`shared-tag-label-${fixedId ?? "new"}`}
          size="sm"
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={MAX_SHARED_TAG_LABEL}
          autoFocus
          onKeyDown={onKeyDown}
        />
      </Field>
      <div>
        <Text as="p" size="xs" weight="medium" tone="muted" className="mb-1.5">{t("color")}</Text>
        <KeywordColorPicker
          value={color}
          onChange={(next) => { setColor(next); setColorPicked(true); }}
          allowCustom
          onInvalidChange={setColorInvalid}
          onCodeKeyDown={onKeyDown}
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={onCancel} leadingIcon={<X className="xs-ic" data-size="xs" aria-hidden="true" />}>
          {t("cancel")}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={save}
          disabled={!valid || saving}
          leadingIcon={saving ? <Spinner size="sm" tone="current" /> : <Check className="xs-ic" data-size="xs" aria-hidden="true" />}
        >
          {t("save")}
        </Button>
      </div>
    </Card>
  );
}

/**
 * The shared tags of one group account. Read-only with "Set by your
 * organisation" when the admin locked `sharedTags`, read-only with a note
 * when the user may not change the group's Inbox, and a one-line note
 * instead of the editor when the server keeps no metadata or couldn't be
 * read.
 */
function SharedAccountTagEditor({ scope, name }: { scope: TagScope; name: string }) {
  const t = useTranslations("shared_tags");
  const key = sharedTagsKey(scope.loginId, scope.accountId);
  const { status } = useAccountTags(scope);
  const entry = useSharedTagsStore((state) => state.entries[key]);
  const nested = useSettingsStore((state) => state.nestedTags);
  const { locked } = useRestriction("sharedTags");
  const rights = useInboxRights(scope, status === "ready");
  const canWrite = maySetSharedTags(rights);
  const editable = !locked && canWrite;
  const [editing, setEditing] = useState<{ id?: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement>());

  const { shared, discovered } = useMemo(() => {
    if (status !== "ready" || !entry) return { shared: [] as KeywordDefinition[], discovered: [] as KeywordDefinition[] };
    const { definitions, discoveredIds } = groupAccountTags(entry.tags, entry.discovered, nested);
    const found = new Set(discoveredIds);
    return { shared: entry.tags, discovered: definitions.filter((tag) => found.has(tag.id)) };
  }, [status, entry, nested]);
  const taken = useMemo(() => [...shared, ...discovered], [shared, discovered]);

  // Back to the row's edit button once a change is saved.
  useEffect(() => {
    if (!focusId) return;
    editButtons.current.get(focusId)?.focus();
    setFocusId(null);
  }, [focusId, shared]);

  if (status === "personal") return null;

  const save = async (change: SharedTagChange) => {
    const client = clientForLogin(scope.loginId);
    if (!client) return false;
    setSaving(true);
    try {
      await saveSharedTags(key, scope.accountId, client, [change]);
      return true;
    } catch (error) {
      if (error instanceof SharedTagsSaveDeferredError) {
        // Kept and shown; sent again when the server answers.
        toast.warning(t("save_failed"));
        return true;
      }
      toast.error(error instanceof MetadataTooLargeError ? t("too_many") : t("save_failed"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const heading = (
    <div className="flex min-w-0 items-center gap-2">
      <Text tone="muted" className="flex shrink-0"><Users className="xs-ic" data-size="sm" aria-hidden="true" /></Text>
      <Text size="sm" weight="medium" truncate>{toUnicodeEmail(name)}</Text>
    </div>
  );

  if (status === "loading") {
    return (
      <div className="space-y-2" data-testid="shared-tags-account" data-status="loading">
        {heading}
        <Text as="p" size="xs" tone="muted" className="flex items-center gap-2">
          <Spinner size="sm" />
          {t("loading")}
        </Text>
      </div>
    );
  }

  if (status === "unsupported" || status === "unavailable") {
    return (
      <div className="space-y-2" data-testid="shared-tags-account" data-status={status}>
        {heading}
        <Text as="p" size="xs" tone="muted" data-testid={`shared-tags-${status}`}>{t(status)}</Text>
      </div>
    );
  }

  const row = (tag: KeywordDefinition, found: boolean) => {
    if (editing && editing.id === tag.id) {
      const raw = entry?.stored?.entries[tag.id];
      // The form shows the stored color when this version knows it.
      const initial = { ...tag, color: knownSharedTagColor(raw?.color) ?? tag.color };
      return (
        <SharedTagForm
          key={tag.id}
          initial={initial}
          fixedId={tag.id}
          taken={taken}
          saving={saving}
          onCancel={() => { setEditing(null); setFocusId(tag.id); }}
          onSave={async (id, value) => {
            const next = found ? { label: value.label, color: value.color ?? tag.color } : value;
            if (await save({ id, value: next })) { setEditing(null); setFocusId(id); }
          }}
        />
      );
    }
    const confirming = editable && confirmDelete === tag.id;
    return (
      <div
        key={tag.id}
        className="flex min-h-[44px] flex-wrap items-center gap-2 px-3 py-1.5 sm:min-h-0 sm:flex-nowrap"
        data-testid="shared-tag-row"
        data-tag-id={tag.id}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TagBadge tagId={tag.id} variant="badge" />
          {found && <Text size="xs" tone="muted" truncate>{t("found_on_messages")}</Text>}
        </div>
        {confirming ? (
          <div className="flex basis-full flex-wrap items-center justify-end gap-1 sm:basis-auto sm:flex-nowrap" data-testid="shared-tag-delete-confirm">
            <Text size="xs" tone="muted">{t("delete_confirm")}</Text>
            <Button
              type="button"
              size="sm"
              variant="danger-ghost"
              onClick={async () => { if (await save({ id: tag.id, value: null })) setConfirmDelete(null); }}
            >
              {t("delete")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="quiet"
              onClick={() => { setConfirmDelete(null); setFocusId(tag.id); }}
            >
              {t("cancel")}
            </Button>
          </div>
        ) : editable && (
          <div className="flex shrink-0 items-center gap-1">
            <IconButton
              ref={(el) => { if (el) editButtons.current.set(tag.id, el); else editButtons.current.delete(tag.id); }}
              onClick={() => { setEditing({ id: tag.id }); setConfirmDelete(null); }}
              tone="muted"
              label={found ? t("name_it", { name: tag.id }) : t("edit_tag", { name: tag.label })}
            >
              {found ? <Plus className="xs-ic" aria-hidden="true" /> : <Pencil className="xs-ic" aria-hidden="true" />}
            </IconButton>
            {!found && (
              <IconButton
                onClick={() => { setConfirmDelete(tag.id); setEditing(null); }}
                tone="danger"
                label={t("delete_tag", { name: tag.label })}
              >
                <Trash2 className="xs-ic" aria-hidden="true" />
              </IconButton>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <TagScopeContext.Provider value={scope}>
      <div className="space-y-2" data-testid="shared-tags-account" data-status="ready" data-editable={editable || undefined}>
        {heading}
        {shared.length === 0 && discovered.length === 0 ? (
          <Text as="p" size="xs" tone="muted">{t("empty")}</Text>
        ) : (
          <DividedList as="div">
            {shared.map((tag) => row(tag, false))}
            {discovered.map((tag) => row(tag, true))}
          </DividedList>
        )}
        {(entry?.pending.length ?? 0) > 0 && (
          <Text as="p" size="xs" tone="muted" data-testid="shared-tags-pending">{t("save_pending")}</Text>
        )}
        {locked ? (
          <OrgLockedNote />
        ) : !canWrite ? (
          <Text as="p" size="xs" tone="muted" data-testid="shared-tags-no-rights">
            {rights === undefined ? t("loading") : t("no_rights")}
          </Text>
        ) : editing && !editing.id ? (
          <SharedTagForm
            taken={taken}
            saving={saving}
            onCancel={() => setEditing(null)}
            onSave={async (id, value) => { if (await save({ id, value })) { setEditing(null); setFocusId(id); } }}
          />
        ) : (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => { setEditing({}); setConfirmDelete(null); }}
            leadingIcon={<Plus className="xs-ic" data-size="xs" aria-hidden="true" />}
          >
            {t("add")}
          </Button>
        )}
      </div>
    </TagScopeContext.Provider>
  );
}

/**
 * Settings > Folders & tags > Shared tags: the tags of each group mailbox
 * the user is a member of. Hidden without group accounts. The account list
 * is worked out again whenever the folder list changes, which it does after
 * every session change.
 */
export function SharedTagSettings() {
  const t = useTranslations("shared_tags");
  const client = useAuthStore((state) => state.client);
  const loginId = useAuthStore((state) => state.activeAccountId);
  const mailboxes = useEmailStore((state) => state.mailboxes);
  const accounts = useMemo(
    () => {
      void mailboxes;
      return client && typeof client.getSharedAccounts === "function"
        ? client.getSharedAccounts().filter((account) => !account.isPrimary && account.capabilities.mail && client.getAccountInfo?.(account.id)?.isPersonal === false)
        : [];
    },
    [client, mailboxes],
  );
  const entries = useSharedTagsStore((state) => state.entries);
  if (!loginId || accounts.length === 0) return null;
  // Sharing by a person isn't a group: shown only once known not to be one.
  const groups = accounts.filter((account) => entries[sharedTagsKey(loginId, account.id)]?.status !== "personal");
  return (
    <div className={groups.length === 0 ? "hidden" : undefined}>
      <SettingsSection id="shared-tags" title={t("title")} description={t("description")}>
        <div className="space-y-5" data-testid="shared-tag-settings">
          {accounts.map((account) => (
            <SharedAccountTagEditor key={account.id} scope={{ loginId, accountId: account.id }} name={account.name} />
          ))}
        </div>
      </SettingsSection>
    </div>
  );
}
