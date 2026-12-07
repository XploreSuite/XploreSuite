"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { UserPlus, Trash2, Share2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DividedList } from "@/components/ui/divided-list";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { OptionList } from "@/components/ui/option-list";
import { PickerRow } from "@/components/ui/picker-row";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { Dialog } from "@/components/ui/dialog";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import type { Principal, PrincipalDirectoryStatus } from "@/lib/jmap/types";
import { detectPreset, presetRights, type AnyRights, type RolePreset, type ShareKind } from "@/lib/jmap/share-rights";
import { loadScopedPrincipalDirectory } from "@/lib/directory-scope";
import { toast } from "@/stores/toast-store";
import { useRestriction } from "@/hooks/use-restriction";
import { allowedLevels } from "@/lib/delegation/delegation";
import { OrgLockedNote } from "./org-locked-note";

interface ShareCollectionDialogProps {
  client: IJMAPClient;
  kind: ShareKind;
  collectionName: string;
  shareWith: Record<string, AnyRights> | null | undefined;
  ownAccountId: string;
  onShare: (principalId: string, rights: AnyRights | null) => Promise<void>;
  onClose: () => void;
}

export function ShareCollectionDialog({
  client,
  kind,
  collectionName,
  shareWith,
  ownAccountId,
  onShare,
  onClose,
}: ShareCollectionDialogProps) {
  const t = useTranslations("sharing");
  const tCommon = useTranslations("common");
  const [allPrincipals, setAllPrincipals] = useState<Principal[]>([]);
  const [directoryStatus, setDirectoryStatus] = useState<PrincipalDirectoryStatus>("ok");
  const [directoryQueriesOff, setDirectoryQueriesOff] = useState(false);
  const [loadingPrincipals, setLoadingPrincipals] = useState(true);
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  // The admin's `sharingRights`: without write, only the read presets.
  const sharingRights = useRestriction("sharingRights");
  const writeAllowed = allowedLevels(sharingRights.allowedValues).includes("write");

  // Load principals on mount
  useEffect(() => {
    let cancelled = false;
    setLoadingPrincipals(true);
    void loadScopedPrincipalDirectory(client).then(({ principals, status, directoryQueriesOff }) => {
      if (cancelled) return;
      setAllPrincipals(principals);
      setDirectoryStatus(status);
      setDirectoryQueriesOff(!!directoryQueriesOff);
      setLoadingPrincipals(false);
    });
    return () => { cancelled = true; };
  }, [client]);

  // Map of every fetched principal by id, used for name/description lookups in
  // the shared list. Must include principals that already have a share so the
  // list shows their name rather than the raw id.
  const allPrincipalsById = useMemo(() => {
    const map = new Map<string, Principal>();
    for (const p of allPrincipals) map.set(p.id, p);
    return map;
  }, [allPrincipals]);

  // Principals available to add: exclude self and anyone already shared with.
  const principals = useMemo(() => {
    const existing = new Set(Object.keys(shareWith || {}));
    return allPrincipals.filter((p) => p.id !== ownAccountId && !existing.has(p.id));
  }, [allPrincipals, ownAccountId, shareWith]);

  const presetOptions: RolePreset[] = [
    ...(kind === "calendar" ? ["freeBusy" as const] : []),
    "read",
    ...(writeAllowed ? ["readWrite" as const, "manager" as const] : []),
  ];

  const handleSetRights = async (principalId: string, preset: RolePreset) => {
    if (preset === "custom") return; // custom is read-only here
    if (!(presetOptions as readonly RolePreset[]).includes(preset)) return;
    const rights = presetRights(kind, preset);
    if (!rights) return;
    setSavingId(principalId);
    try {
      await onShare(principalId, rights);
      toast.success(t("share_updated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("share_failed"));
    } finally {
      setSavingId(null);
    }
  };

  const handleRemove = async (principalId: string) => {
    setSavingId(principalId);
    try {
      await onShare(principalId, null);
      toast.success(t("share_removed"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("share_failed"));
    } finally {
      setSavingId(null);
    }
  };

  const handleAdd = async (principal: Principal) => {
    const rights = presetRights(kind, "read");
    if (!rights) return;
    setSavingId(principal.id);
    try {
      await onShare(principal.id, rights);
      setShowAdd(false);
      setSearch("");
      toast.success(t("share_added"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("share_failed"));
    } finally {
      setSavingId(null);
    }
  };

  const filteredPrincipals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return principals;
    return principals.filter((p) =>
      p.name.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q) ||
      p.description?.toLowerCase().includes(q)
    );
  }, [principals, search]);

  const sharedEntries = useMemo(() => {
    return Object.entries(shareWith || {}) as [string, AnyRights][];
  }, [shareWith]);



  return (
    // The shared dialog shell (R4): focus moves in and comes back, Escape
    // and the close X work from anywhere in it.
    <Dialog
      isOpen
      onClose={onClose}
      title={t("title", { name: collectionName })}
      icon={<Share2 className="xs-ic" data-tone="primary" aria-hidden="true" />}
      size="lg"
      footer={<Button onClick={onClose}>{tCommon("close")}</Button>}
    >
        <div className="pt-4 space-y-4">
          <Text as="p" tone="muted">{t("description")}</Text>
          {!writeAllowed && <OrgLockedNote />}

          {sharedEntries.length === 0 && !showAdd && (
            <Text as="p" tone="muted" className="py-4 text-center">
              {t("no_shares")}
            </Text>
          )}

          {sharedEntries.length > 0 && (
            <DividedList>
              {sharedEntries.map(([principalId, rights]) => {
                const principal = allPrincipalsById.get(principalId);
                // Stalwart 1.0 with directory queries off hides every principal
                // the user has no relationship with, so a sharee may have no name.
                const unresolved = !principal && !loadingPrincipals;
                const preset = detectPreset(kind, rights);
                return (
                  <li key={principalId} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar
                      name={principal?.name}
                      email={principal?.email ?? undefined}
                      size="sm"
                      className="shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <Text as="div" weight="medium" truncate>
                        {principal?.name || principal?.email || (unresolved ? t("unknown_user") : principalId)}
                      </Text>
                      {unresolved && (
                        <Text as="div" size="xs" tone="muted" truncate>{principalId}</Text>
                      )}
                      {principal?.description && (
                        <Text as="div" size="xs" tone="muted" truncate>
                          {principal.description}
                        </Text>
                      )}
                    </div>
                    <NativeSelect
                        size="sm"
                        aria-label={t("access_for", { name: principal?.name || principal?.email || principalId })}
                        value={preset}
                        onChange={(e) => handleSetRights(principalId, e.target.value as RolePreset)}
                        disabled={savingId === principalId}
                      >
                        {presetOptions.map((p) => (
                          <option key={p} value={p}>{t(`preset.${p}`)}</option>
                        ))}
                        {/* A grant the admin no longer lets users give stays named, but can't be picked. */}
                        {!presetOptions.includes(preset) && (
                          <option value={preset} disabled>{t(`preset.${preset}`)}</option>
                        )}
                    </NativeSelect>
                    <IconButton
                      label={t("remove")}
                      tone="danger"
                      onClick={() => handleRemove(principalId)}
                      loading={savingId === principalId}
                    >
                      <Trash2 />
                    </IconButton>
                  </li>
                );
              })}
            </DividedList>
          )}

          {!showAdd && (
            <Button
              variant="outline"
              onClick={() => setShowAdd(true)}
              leadingIcon={<UserPlus />}
              className="w-full"
            >
              {t("add_person")}
            </Button>
          )}

          {showAdd && (
            <Card>
            <div className="flex flex-col gap-2 p-3">
              <Input
                aria-label={t("search_placeholder")}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("search_placeholder")}
                autoFocus
              />
              {/* The list below is partial or empty for a reason the user
                  can't see otherwise; say so instead of "no users found". Only
                  Stalwart 1.0's own refusal says who is still listed and what
                  an administrator can do: a 0.16 role without the permission
                  gets another refusal, and a list of everyone after it. */}
              {!loadingPrincipals && directoryStatus !== "ok" && (
                <Text as="p" size="xs" tone="muted" role="status">
                  {directoryStatus === "error"
                    ? t("directory_failed")
                    : directoryQueriesOff ? t("directory_restricted") : t("directory_not_browsable")}
                </Text>
              )}
              <div className="max-h-48 overflow-y-auto">
                {loadingPrincipals && (
                  <div className="flex items-center justify-center gap-2 py-4">
                    <Spinner size="sm" />
                    <Text tone="muted">{t("loading_principals")}</Text>
                  </div>
                )}
                {!loadingPrincipals && filteredPrincipals.length === 0 && (search.trim() || directoryStatus === "ok") && (
                  <Text as="p" size="xs" tone="muted" className="text-center py-3">
                    {search.trim() ? t("no_match") : t("no_principals")}
                  </Text>
                )}
                {!loadingPrincipals && filteredPrincipals.length > 0 && (
                  <OptionList label={t("add_person")}>
                    {filteredPrincipals.map((p) => (
                      <PickerRow
                        key={p.id}
                        role="option"
                        onClick={() => handleAdd(p)}
                        disabled={savingId === p.id}
                        aria-busy={savingId === p.id || undefined}
                        icon={<Avatar name={p.name} email={p.email ?? undefined} size="sm" />}
                        hint={p.email && p.email !== p.name ? <span dir="ltr">{p.email}</span> : undefined}
                      >
                        <span className="inline-flex items-center gap-2">
                          <span>{p.name}</span>
                          {p.type === "group" && <Badge variant="secondary">{t("group")}</Badge>}
                          {savingId === p.id && <Spinner size="sm" />}
                        </span>
                      </PickerRow>
                    ))}
                  </OptionList>
                )}
              </div>
              <div className="flex justify-end pt-1">
                <Button variant="ghost" size="sm" onClick={() => { setShowAdd(false); setSearch(""); }}>
                  {tCommon("cancel")}
                </Button>
              </div>
            </div>
            </Card>
          )}
        </div>

    </Dialog>
  );
}
