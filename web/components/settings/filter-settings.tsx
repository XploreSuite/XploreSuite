"use client";

import { MoveButtons } from "@/components/ui/move-buttons";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import { SettingsSection, ToggleSwitch, useAdvancedVisibility } from "./settings-section";
import { Button } from "@/components/ui/button";
import { TermInfo } from "@/components/ui/term";
import { IconButton } from "@/components/ui/icon-button";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Card } from "@/components/ui/card";
import { Code as CodeBlock } from "@/components/ui/code";
import { EmptyState } from "@/components/ui/empty-state";
import { SortableList, SortableRow } from "@/components/ui/sortable-row";
import { Spinner } from "@/components/ui/spinner";
import { RuleChip, RuleJoin, RuleLine, RuleLines, RulePart } from "@/components/ui/rule-summary";
import { Text } from "@/components/ui/text";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { RuleEditor } from "@/components/filters/rule-editor";
import { previewRule } from "@/lib/filters/rule-preview";
import { SieveEditorModal } from "@/components/filters/sieve-editor-modal";
import { useFilterStore } from "@/stores/filter-store";
import { useAuthStore } from "@/stores/auth-store";
import { useEmailStore } from "@/stores/email-store";
import { useSettingsStore } from "@/stores/settings-store";
import { toast } from "@/stores/toast-store";
import type { FilterRule } from "@/lib/jmap/sieve-types";
import type { Mailbox } from "@/lib/jmap/types";
import { forwardsAround, inRunOrder, worstCaseForwards } from "@/lib/filters/forward-limit";
import { isPeriodBoundary, periodStatus, supportsPeriods } from "@/lib/sieve/period";
import { supportsRegex } from "@/lib/sieve/regex";
import { isManagedScriptName } from "@/lib/sieve/generator";
import { formatDateTime } from "@/lib/utils";
import { useVacationStore } from "@/stores/vacation-store";
import { useManagedAccountStore } from "@/stores/managed-account-store";
import { runRuleOnScope, type ApplyScope } from "@/lib/filters/rule-scope";
import { resolveMailboxRuleTarget } from "@/lib/filters/quick-rule-target";
import { localizeMailboxName } from "@/lib/mailbox-label";
import {
  Plus,
  Trash2,
  Code,
  ChevronRight,
  Filter,
  RotateCcw,
  PalmtreeIcon,
  Lock,
} from "@/components/icons";

function isReadonlyRule(r: FilterRule): boolean {
  return r.origin === "external" || r.origin === "opaque";
}

/**
 * The rule's period ("5 Oct 2026, 08:00 – …") and, for a rule that is on,
 * where now falls in it; null without a period.
 */
function usePeriodLabel(rule: FilterRule): { range: string; status: string | null } | null {
  const t = useTranslations("settings.filters");
  const timeFormat = useSettingsStore((s) => s.timeFormat);
  const status = periodStatus(rule);
  if (!status) return null;
  const format = (boundary: string | undefined) => isPeriodBoundary(boundary)
    ? formatDateTime(boundary, timeFormat, { day: "numeric", month: "short", year: "numeric" })
    : "…";
  return {
    range: `${format(rule.activeFrom)} – ${format(rule.activeUntil)}`,
    // A rule that is off does nothing in any period; "active" next to it
    // would say otherwise.
    status: rule.enabled ? t(`period_status_${status}`) : null,
  };
}

export function RuleSummary({ rule }: { rule: FilterRule }) {
  const t = useTranslations("settings.filters");
  const period = usePeriodLabel(rule);

  const conditions = rule.conditions.slice(0, 2).map((c) => {
    const field = t(`condition_fields.${c.field}`);
    // "All messages" says it all: no comparator, no value.
    if (c.field === "all") return field;
    const comparator = t(`comparators.${c.comparator}`);
    // has_any is a no-value test ("attachment is present"); appending
    // `""` would look broken in the summary line.
    if (c.field === "attachment" && c.comparator === "has_any") {
      return `${field} ${comparator}`;
    }
    // Multi-value conditions render as "a" / "b" / "c" with the locale's
    // OR-glue between items so the line still reads as natural language.
    const valueStr = Array.isArray(c.value)
      ? c.value.map((v) => `"${v}"`).join(` ${t("or")} `)
      : `"${c.value}"`;
    return `${field} ${comparator} ${valueStr}`;
  });

  const joiner = rule.matchType === "all" ? t("and") : t("or");

  const extra = rule.conditions.length > 2
    ? ` (+${rule.conditions.length - 2})`
    : "";

  const actions = rule.actions.slice(0, 2).map((a) => {
    const action = t(`action_types.${a.type}`);
    return a.value ? `${action} "${a.value}"` : action;
  });

  return (
    <Text as="div" size="xs" tone="muted" className="break-words">
      <span className="inline">
        {conditions.map((cond, i) => (
          <span key={i}>
            {i > 0 && <RuleJoin> {joiner} </RuleJoin>}
            {cond}
          </span>
        ))}
        {extra}
      </span>
      {" "}<span className="mx-0.5" aria-hidden="true">→</span>{" "}
      <span className="inline">
        {actions.map((act, i) => (
          <span key={i}>
            {i > 0 && ", "}
            {act}
          </span>
        ))}
      </span>
      {period && <span className="ms-1">· {period.range}{period.status && ` (${period.status})`}</span>}
    </Text>
  );
}

export function VisualRuleSummary({ rule }: { rule: FilterRule }) {
  const t = useTranslations("settings.filters");
  const period = usePeriodLabel(rule);

  const joiner = rule.matchType === "all" ? t("and") : t("or");
  const matchLabel = rule.matchType === "all" ? t("match_all_conditions") : t("match_any_condition");

  return (
    <RuleLines>
      <RuleLine keyword={t("if")} tone="info">
        {rule.conditions.map((c, i) => {
          const field = t(`condition_fields.${c.field}`);
          // "All messages" says it all: no comparator, no value.
          const everyMessage = c.field === "all";
          const comparator = everyMessage ? null : t(`comparators.${c.comparator}`);
          return (
            <span key={i} className="contents">
              {i > 0 && <RuleJoin>{joiner}</RuleJoin>}
              <RuleChip>
                <RulePart tone="info">{field}</RulePart>
                {!everyMessage && <RulePart muted>{comparator}</RulePart>}
                {!everyMessage && !(c.field === "attachment" && c.comparator === "has_any") && (
                  // The values of one condition stay in its chip, where "or"
                  // cannot be mistaken for the joiner between conditions. They
                  // wrap between each other under the first value, the "or"
                  // leading the next line; a single value too long for any
                  // line breaks inside itself instead of leaving the card.
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-1">
                    {(Array.isArray(c.value) ? c.value : [c.value]).map((v, k) => (
                      <span key={k} className="min-w-0 wrap-anywhere">
                        {k > 0 && <RuleJoin>{t("or")} </RuleJoin>}
                        “{v}”
                      </span>
                    ))}
                  </span>
                )}
              </RuleChip>
            </span>
          );
        })}
        <RuleJoin>({matchLabel})</RuleJoin>
      </RuleLine>

      <RuleLine keyword={t("then")} tone="ok">
        {rule.actions.map((a, i) => {
          const action = t(`action_types.${a.type}`);
          return (
            <span key={i} className="contents">
              {i > 0 && <RulePart muted aria-hidden="true">›</RulePart>}
              <RuleChip>
                <RulePart tone="ok">{action}</RulePart>
                {a.value && <RulePart muted className="min-w-0 wrap-anywhere">“{a.value}”</RulePart>}
              </RuleChip>
            </span>
          );
        })}
      </RuleLine>

      {period && (
        <RuleLine keyword={t("period_title")} tone="primary">
          <RuleChip>{period.range}</RuleChip>
          {period.status && <RuleJoin>({period.status})</RuleJoin>}
        </RuleLine>
      )}
    </RuleLines>
  );
}

export function FilterSettings() {
  const t = useTranslations("settings.filters");
  const tNotifications = useTranslations("notifications");
  const tSidebar = useTranslations("sidebar");
  // The raw script editor is for people who asked for the advanced settings,
  // unless the script is one only it can edit. A search result shows it once.
  // It follows the switch itself too, so it stays hidden outside a settings page.
  const showAdvanced = useSettingsStore((s) => s.showAdvancedSettings);
  const rawEditor = useAdvancedVisibility(true);
  const showRawEditor = rawEditor.visible && (showAdvanced || rawEditor.revealed);
  const { client } = useAuthStore();
  const storeMailboxes = useEmailStore((s) => s.mailboxes);
  const fetchMailboxes = useEmailStore((s) => s.fetchMailboxes);
  const expandedFilterView = useSettingsStore((s) => s.expandedFilterView);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const {
    rules,
    isLoading,
    isSaving,
    error,
    isSupported,
    isOpaque,
    rawScript,
    vacationSettings,
    includeVacation,
    vacationScriptName,
    vacationForward,
    serverRules,
    sieveCapabilities,
    selectAccount,
    saveFilters,
    addRule,
    updateRule,
    deleteRule,
    reorderRules,
    toggleRule,
    setRawScript,
    resetToVisualBuilder,
    validateScript,
  } = useFilterStore();

  // Scoped to a shared/group account when the settings panel is managing one.
  const managedAccountId = useManagedAccountStore((s) => s.managedAccountId);
  const isPrimaryAccount = !managedAccountId;

  // Folders offered as "move to" targets in the rule editor must belong to the
  // account whose filters we're editing. For a shared account, fetch that
  // account's mailboxes (the email store only holds the active account's). They
  // are this account's own folders within its Sieve context, so present them as
  // non-shared — otherwise the rule modal filters them out (it drops isShared
  // mailboxes, which are normally other accounts' folders merged into the view).
  const [scopedMailboxes, setScopedMailboxes] = useState<Mailbox[]>([]);
  useEffect(() => {
    if (!client || !managedAccountId) {
      setScopedMailboxes([]);
      return;
    }
    let cancelled = false;
    void client
      .getMailboxes(managedAccountId)
      .then((mbs) => {
        if (!cancelled) setScopedMailboxes(mbs.map((mb) => ({ ...mb, isShared: false })));
      })
      .catch(() => {
        if (!cancelled) setScopedMailboxes([]);
      });
    return () => { cancelled = true; };
  }, [client, managedAccountId]);

  // The "move to" folder list for the primary account comes from the email
  // store, which is normally populated when the mail view mounts. When the app
  // is opened or refreshed directly on Settings (the mail view never mounted),
  // that store is empty, leaving the rule editor's folder dropdown blank. Fetch
  // mailboxes on demand here so Filters never depends on having visited Inbox
  // first. fetchMailboxes guards against transient empty results and selecting
  // an inbox, so it's safe to call independently; a ref keeps it to one attempt
  // per client.
  const primaryFetchClientRef = useRef<typeof client | null>(null);
  useEffect(() => {
    if (managedAccountId || !client || storeMailboxes.length > 0) return;
    if (primaryFetchClientRef.current === client) return;
    primaryFetchClientRef.current = client;
    void fetchMailboxes(client);
  }, [client, managedAccountId, storeMailboxes.length, fetchMailboxes]);

  const mailboxes = managedAccountId ? scopedMailboxes : storeMailboxes;

  const vacationStoreEnabled = useVacationStore((s) => s.isEnabled);
  // Vacation uses a separate per-(primary)-account mechanism (RFC 9661), so the
  // "vacation active" banner only applies when editing the personal account.
  // An include of Stalwart 1.2's "managed" stays while the auto-reply is off
  // (stores/filter-store.ts), so only the server says whether that one is on.
  const includesAutoReply = includeVacation && !isManagedScriptName(vacationScriptName);
  const vacationEnabled =
    isPrimaryAccount && (vacationStoreEnabled || vacationSettings?.isEnabled || includesAutoReply);

  const [editingRule, setEditingRule] = useState<FilterRule | undefined>();
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [showSieveEditor, setShowSieveEditor] = useState(false);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const draggedIndexRef = useRef<number | null>(null);

  // A message can collect only so many forwards on this server. The rules run
  // in the order listed, behind the out of office forwarding, and one that
  // stops ends the script for its messages, so the order counts (see
  // lib/filters/forward-limit.ts).
  const redirectLimit = sieveCapabilities?.maxNumberRedirects;
  const runOrder = inRunOrder(rules, vacationForward);
  const tooManyForwards =
    typeof redirectLimit === "number" && redirectLimit > 0 && worstCaseForwards(runOrder) > redirectLimit;
  // A limit of 0: the server runs no redirect, so the rules' forwards do nothing.
  const forwardsIgnored = redirectLimit === 0 && worstCaseForwards(rules) > 0;
  // The edited rule where it is; a new one goes below Bulwark's own rules.
  const editedIndex = editingRule ? rules.findIndex((r) => r.id === editingRule.id) : -1;
  const forwardsOfEdited = forwardsAround(
    runOrder,
    runOrder.length - rules.length +
      (editedIndex >= 0 ? editedIndex : rules.filter((r) => !isReadonlyRule(r)).length),
    editedIndex >= 0,
  );

  useEffect(() => {
    if (client && isSupported) {
      // Always pass a concrete account id (managed shared account, or the
      // primary Sieve account) so switching never falls back to a stale
      // previously-selected account.
      void selectAccount(client, managedAccountId ?? client.getSieveAccountId());
    }
  }, [client, isSupported, managedAccountId, selectAccount]);

  const handleToggle = useCallback(
    async (ruleId: string) => {
      toggleRule(ruleId);
      if (client) {
        try {
          await saveFilters(client);
        } catch {
          toggleRule(ruleId);
          toast.error(tNotifications("filters_save_failed"));
        }
      }
    },
    [client, toggleRule, saveFilters, tNotifications]
  );

  // A rule can be put back as it was, so it goes at once with an Undo (R3).
  const handleDelete = useCallback(
    async (ruleId: string) => {
      const before = useFilterStore.getState().rules;
      const deletedRule = before.find((r) => r.id === ruleId);
      if (!deletedRule) return;
      deleteRule(ruleId);
      if (!client) return;
      const putBack = () => useFilterStore.setState({ rules: before });
      try {
        await saveFilters(client);
      } catch {
        putBack();
        toast.error(tNotifications("filters_save_failed"));
        return;
      }
      toast.success(tNotifications("filters_deleted"), {
        action: {
          label: tNotifications("rule_undo"),
          onClick: () => {
            if (useFilterStore.getState().rules.some((r) => r.id === ruleId)) return;
            const current = useFilterStore.getState().rules;
            putBack();
            saveFilters(client).catch(() => {
              useFilterStore.setState({ rules: current });
              toast.error(tNotifications("filters_save_failed"));
            });
          },
        },
      });
    },
    [client, deleteRule, saveFilters, tNotifications]
  );

  // A rule only sees new mail. Its dialog offers to sort what is already in
  // the Inbox too, as Gmail's "Also apply filter to matching conversations"
  // does: for the user's own account, where the Inbox can be searched.
  const inboxOffer = useMemo(() => {
    if (!isPrimaryAccount || !client) return null;
    const inbox = storeMailboxes.find((m) => m.role === "inbox" && !m.isShared);
    const target = inbox ? resolveMailboxRuleTarget(inbox) : null;
    if (!inbox || !target || target.client !== client) return null;
    const folder = localizeMailboxName(inbox.role, inbox.name, (k) => tSidebar(`mailboxes.${k}`));
    return { inbox, target, folder };
  }, [isPrimaryAccount, client, storeMailboxes, tSidebar]);

  const handleSaveRule = useCallback(
    async (rule: FilterRule, options?: { applyTo: ApplyScope }) => {
      const previousRules = [...rules];
      if (editingRule) {
        updateRule(rule.id, rule);
      } else {
        addRule(rule);
      }
      setShowRuleModal(false);
      setEditingRule(undefined);

      if (client) {
        try {
          await saveFilters(client);
        } catch {
          useFilterStore.setState({ rules: previousRules });
          toast.error(tNotifications("filters_save_failed"));
          return;
        }
        // The box in the dialog: run the saved rule over the Inbox now.
        if (options?.applyTo && options.applyTo !== "new" && inboxOffer) {
          void runRuleOnScope(inboxOffer.target, rule, options.applyTo, inboxOffer.inbox.id, {
            running: (name) => t("editor.applying", { name }),
            applied: (count) => tNotifications("rule_applied", { count }),
            failed: tNotifications("rule_apply_failed"),
          });
        }
      }
    },
    [editingRule, updateRule, addRule, rules, client, saveFilters, tNotifications, inboxOffer, t]
  );

  const handleSaveSieve = useCallback(
    async (content: string) => {
      setRawScript(content);
      useFilterStore.setState({ isOpaque: true, rules: [] });
      if (client) {
        try {
          await saveFilters(client);
          toast.success(tNotifications("filters_saved"));
          setShowSieveEditor(false);
        } catch {
          toast.error(tNotifications("filters_save_failed"));
        }
      }
    },
    [client, setRawScript, saveFilters, tNotifications]
  );

  const { dialogProps: confirmProps, confirm } = useConfirmDialog();
  // The script typed in the raw editor is thrown away, so it asks first (R3).
  const handleResetToVisual = useCallback(async () => {
    const ok = await confirm({
      title: t("reset_title"),
      message: t("reset_warning"),
      confirmText: t("confirm_reset"),
      variant: "destructive",
    });
    if (!ok) return;
    resetToVisualBuilder();
    if (client) {
      try {
        await saveFilters(client);
        toast.success(tNotifications("filters_saved"));
      } catch {
        toast.error(tNotifications("filters_save_failed"));
      }
    }
  }, [confirm, t, resetToVisualBuilder, client, saveFilters, tNotifications]);

  const handleValidate = useCallback(
    async (content: string) => {
      if (!client) return { isValid: false, errors: ["No client"] };
      return validateScript(client, content);
    },
    [client, validateScript]
  );

  const handleDragStart = useCallback(
    (e: React.DragEvent, index: number) => {
      draggedIndexRef.current = index;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(index));
    },
    []
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent, index: number) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDragOverIndex(index);
    },
    []
  );

  // Dragging and the Move up / Move down buttons both end here.
  const moveRule = useCallback(
    async (fromIndex: number, dropIndex: number) => {
      if (fromIndex === dropIndex || dropIndex < 0 || dropIndex >= rules.length) return;
      const previousOrder = rules.map((r) => r.id);
      const newOrder = [...previousOrder];
      const [moved] = newOrder.splice(fromIndex, 1);
      newOrder.splice(dropIndex, 0, moved);
      reorderRules(newOrder);

      if (client) {
        try {
          await saveFilters(client);
        } catch {
          reorderRules(previousOrder);
          toast.error(tNotifications("filters_save_failed"));
        }
      }
    },
    [rules, reorderRules, client, saveFilters, tNotifications]
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent, dropIndex: number) => {
      e.preventDefault();
      setDragOverIndex(null);
      const fromIndex = draggedIndexRef.current;
      if (fromIndex === null) return;
      await moveRule(fromIndex, dropIndex);
    },
    [moveRule]
  );

  const handleDragEnd = useCallback(() => {
    draggedIndexRef.current = null;
    setDragOverIndex(null);
  }, []);

  if (!isSupported) {
    return (
      <SettingsSection title={t("title")} description={t("description")}>
        <Text as="div" size="sm" tone="muted" className="py-4">
          {t("not_supported")}
        </Text>
      </SettingsSection>
    );
  }

  // A reload in the background (another device or tab changed the script)
  // must not take away a dialog the user is typing in: while one is open,
  // the page keeps what it has.
  const editing = showRuleModal || showSieveEditor;

  if (isLoading && !editing) {
    return (
      <SettingsSection title={t("title")} description={t("description")}>
        <Text as="div" size="sm" tone="muted" className="flex items-center gap-2 py-4">
          <Spinner size="sm" />
          {t("loading")}
        </Text>
      </SettingsSection>
    );
  }

  if (error && !editing) {
    return (
      <SettingsSection title={t("title")} description={t("description")}>
        <Text as="div" size="sm" tone="bad" className="py-4">
          {t("fetch_error")}
        </Text>
      </SettingsSection>
    );
  }

  return (
    <div className="space-y-6">
      <SettingsSection id="rules" title={t("title")} description={t("description")}>
        {isOpaque && (
          <Banner
            variant="warning"
            layout="callout"
            actions={(
              <>
                <Button type="button" size="sm" variant="secondary" onClick={() => setShowSieveEditor(true)}>
                  {t("open_sieve_editor")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger-ghost"
                  onClick={() => void handleResetToVisual()}
                  leadingIcon={<RotateCcw className="xs-ic" data-size="xs" aria-hidden="true" />}
                >
                  {t("reset_to_visual")}
                </Button>
              </>
            )}
          >
            {t("opaque_warning")}
          </Banner>
        )}

        {/* Shown so nothing in the filters script runs out of the user's sight. */}
        {!isOpaque && serverRules && (
          <Card className="flex items-start gap-3 p-3" data-testid="server-rules">
            <Text tone="muted" className="flex pt-0.5" aria-hidden="true">
              <Lock className="xs-ic" aria-hidden="true" />
            </Text>
            <div className="flex-1 min-w-0">
              <Text as="p" size="sm" weight="medium">{t("server_rules")}</Text>
              <Text as="p" size="xs" tone="muted">{t("server_rules_description")}</Text>
              <CodeBlock block dir="ltr" className="mt-1.5 max-h-32 overflow-y-auto">
                {serverRules}
              </CodeBlock>
            </div>
          </Card>
        )}

        {!isOpaque && vacationEnabled && (
          <Banner
            variant="success"
            layout="callout"
            icon={<PalmtreeIcon className="xs-ic" aria-hidden="true" />}
            title={t("vacation_active")}
            actions={(
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  try { localStorage.setItem('settings-active-tab', 'vacation'); } catch { /* ignore */ }
                  window.dispatchEvent(new CustomEvent('settings-tab-change', { detail: 'vacation' }));
                }}
                trailingIcon={<ChevronRight className="xs-ic rtl:-scale-x-100" data-size="xs" aria-hidden="true" />}
              >
                {t("vacation_configure")}
              </Button>
            )}
          >
            {t("vacation_active_description")}
          </Banner>
        )}

        {!isOpaque && rules.length === 0 && !vacationEnabled && (
          <EmptyState icon={Filter} title={t("no_rules")} compact />
        )}

        {!isOpaque && forwardsIgnored && (
          <Text as="p" size="xs" tone="warn">
            {t("forward_unavailable")}
          </Text>
        )}

        {!isOpaque && tooManyForwards && (
          <Text as="p" size="xs" tone="warn">
            {t("forward_limit", { count: redirectLimit })}
          </Text>
        )}

        {!isOpaque && rules.length > 0 && (
          <SortableList label={t("rule_list")}>
            {rules.map((rule, index) => {
              const readonly = isReadonlyRule(rule);

              if (readonly) {
                const label = rule.originLabel || t("origin_external");
                const tooltip = t("managed_by_tooltip", { source: label });
                const hasStructuredSummary =
                  rule.origin === "external" &&
                  rule.conditions.length > 0 &&
                  rule.actions.length > 0;
                return (
                  <SortableRow key={rule.id} grip={false} draggable={false} title={tooltip}>
                    <Text tone="muted" className="flex self-start pt-0.5" role="img" aria-label={tooltip}>
                      <Lock className="xs-ic" aria-hidden="true" />
                    </Text>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Text as="p" size="sm" weight="medium" truncate>
                          {rule.name}
                        </Text>
                        <Badge variant="secondary">
                          {label}
                        </Badge>
                      </div>
                      {hasStructuredSummary ? (
                        expandedFilterView ? (
                          <VisualRuleSummary rule={rule} />
                        ) : (
                          <RuleSummary rule={rule} />
                        )
                      ) : rule.rawBlock ? (
                        <CodeBlock block className="mt-1.5 max-h-32 overflow-y-auto">
                          {rule.rawBlock.trim()}
                        </CodeBlock>
                      ) : null}
                    </div>
                  </SortableRow>
                );
              }

              return (
                <SortableRow
                  key={rule.id}
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDrop={(e) => handleDrop(e, index)}
                  onDragEnd={handleDragEnd}
                  dropTarget={dragOverIndex === index}
                  dimmed={!rule.enabled}
                  title={t("drag_to_reorder")}
                >
                  <div className="pt-0.5">
                    <ToggleSwitch
                      checked={rule.enabled}
                      onChange={() => handleToggle(rule.id)}
                      ariaLabel={rule.name}
                    />
                  </div>

                  {/* On a phone the name and summary get a line of their own, under the controls. */}
                  <div
                    className="flex-1 min-w-0 cursor-pointer max-sm:order-last max-sm:basis-full"
                    onClick={() => {
                      setEditingRule(rule);
                      setShowRuleModal(true);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setEditingRule(rule);
                        setShowRuleModal(true);
                      }
                    }}
                  >
                    <Text as="p" size="sm" weight="medium" truncate>
                      {rule.name}
                    </Text>
                    {expandedFilterView ? (
                      <VisualRuleSummary rule={rule} />
                    ) : (
                      <RuleSummary rule={rule} />
                    )}
                  </div>

                  {/* The order decides which rule runs first: also by keyboard. */}
                  <MoveButtons
                    index={index}
                    count={rules.length}
                    name={rule.name}
                    onMove={(from, to) => void moveRule(from, to)}
                    className="max-sm:ms-auto"
                  />
                  <IconButton
                    label={t("delete_rule")}
                    onClick={() => void handleDelete(rule.id)}
                    tone="danger"
                  >
                    <Trash2 />
                  </IconButton>
                </SortableRow>
              );
            })}
          </SortableList>
        )}
      </SettingsSection>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {!isOpaque && (
            <Button
              variant="outline"
              size="sm"
              data-search-label={t("add_rule")}
              onClick={() => {
                setEditingRule(undefined);
                setShowRuleModal(true);
              }}
              leadingIcon={<Plus className="xs-ic" aria-hidden="true" />}
            >
              {t("add_rule")}
            </Button>
          )}
          {(showRawEditor || isOpaque) && (
            <>
              <Button
                variant="outline"
                size="sm"
                {...rawEditor.marker}
                data-search-label={t("raw_editor")}
                onClick={() => setShowSieveEditor(true)}
                leadingIcon={<Code className="xs-ic" aria-hidden="true" />}
              >
                {t("raw_editor")}
              </Button>
              <TermInfo id="sieve" />
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {isSaving && (
            <Text as="div" size="sm" tone="muted" className="flex items-center gap-2" role="status">
              <Spinner size="sm" />
              {t("saving")}
            </Text>
          )}
          {!isOpaque && rules.length > 0 && (
            <div className="flex items-center gap-2">
              <Text size="xs" tone="muted">{t("show_rule_details")}</Text>
              <ToggleSwitch
                checked={expandedFilterView}
                onChange={(v) => updateSetting("expandedFilterView", v)}
                ariaLabel={t("show_rule_details")}
              />
            </div>
          )}
        </div>
      </div>

      {showRuleModal && (
        <RuleEditor
          rule={editingRule}
          previewMatches={inboxOffer ? (r, o) => previewRule(inboxOffer.target, r, { ...o, folderId: inboxOffer.inbox.id }) : undefined}
          onDelete={editingRule ? () => {
            const id = editingRule.id;
            setShowRuleModal(false);
            setEditingRule(undefined);
            void handleDelete(id);
          } : undefined}
          mailboxes={mailboxes}
          maxRedirects={sieveCapabilities?.maxNumberRedirects}
          periodsSupported={supportsPeriods(sieveCapabilities?.sieveExtensions)}
          regexSupported={supportsRegex(sieveCapabilities?.sieveExtensions)}
          forwardsBefore={forwardsOfEdited.before}
          forwardsAfter={forwardsOfEdited.after}
          offerApplyToExisting={!!inboxOffer}
          applyExistingFolder={inboxOffer?.folder}
          onSave={handleSaveRule}
          onClose={() => {
            setShowRuleModal(false);
            setEditingRule(undefined);
          }}
        />
      )}

      {showSieveEditor && (
        <SieveEditorModal
          content={rawScript}
          onSave={handleSaveSieve}
          onClose={() => setShowSieveEditor(false)}
          onValidate={handleValidate}
        />
      )}
      <ConfirmDialog {...confirmProps} />
    </div>
  );
}
