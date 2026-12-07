"use client";

import { MoveButtons } from "@/components/ui/move-buttons";
import { SortableRow } from "@/components/ui/sortable-row";
import { useState, useCallback, useRef, useId } from "react";
import { useTranslations } from "next-intl";
import { Plus, Pencil, Trash2, ExternalLink, PanelRight, Lock } from "@/components/icons";
import { iconForName } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { SettingsSection, SettingItem, ToggleSwitch } from "./settings-section";
import { IconPicker } from "@/components/layout/icon-picker";
import { useSettingsStore, type SidebarApp } from "@/stores/settings-store";
import { useManagedSidebarApps } from "@/hooks/use-resolved-sidebar-apps";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { generateUUID } from "@/lib/utils";

interface SidebarAppFormData {
  name: string;
  url: string;
  icon: string;
  openMode: "tab" | "inline";
  showOnMobile: boolean;
}

function AppForm({
  app,
  onSave,
  onCancel,
}: {
  app?: SidebarApp;
  onSave: (data: SidebarAppFormData) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("sidebar_apps");
  const isEditing = !!app;

  const [formData, setFormData] = useState<SidebarAppFormData>({
    name: app?.name || "",
    url: app?.url || "",
    icon: app?.icon || "Globe",
    openMode: app?.openMode || "tab",
    showOnMobile: app?.showOnMobile ?? false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.name.trim()) {
      newErrors.name = t("name_required");
    }
    if (!formData.url.trim()) {
      newErrors.url = t("url_required");
    } else {
      try {
        const parsed = new URL(formData.url);
        if (!["http:", "https:"].includes(parsed.protocol)) {
          newErrors.url = t("url_invalid");
        }
      } catch {
        newErrors.url = t("url_invalid");
      }
    }
    if (!formData.icon) {
      newErrors.icon = t("icon_required");
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    onSave(formData);
  };

  const iconLabelId = useId();
  const openModeLabelId = useId();
  const SelectedIcon = formData.icon
    ? iconForName(formData.icon)
    : null;

  return (
    <form onSubmit={handleSubmit}>
      <Card ground="sunken" className="flex flex-col gap-4 p-4">
        <Field label={t("name_label")} error={errors.name}>
          <Input
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder={t("name_placeholder")}
          />
        </Field>

        <Field label={t("url_label")} error={errors.url}>
          <Input
            dir="ltr"
            value={formData.url}
            onChange={(e) => setFormData({ ...formData, url: e.target.value })}
            placeholder="https://example.com"
          />
        </Field>

        <div className="flex flex-col gap-2" role="group" aria-labelledby={iconLabelId}>
          <Text as="span" id={iconLabelId} weight="medium">{t("icon_label")}</Text>
          <div className="flex items-center gap-2">
            {SelectedIcon && <SelectedIcon className="xs-ic" data-tone="muted" aria-hidden="true" />}
            <Text tone="muted">{formData.icon}</Text>
          </div>
          <IconPicker value={formData.icon} onChange={(icon) => setFormData({ ...formData, icon })} />
          {errors.icon && <Text as="p" size="xs" tone="bad" role="alert">{errors.icon}</Text>}
        </div>

        <div className="flex flex-col gap-2">
          <Text as="span" id={openModeLabelId} weight="medium">{t("open_mode_label")}</Text>
          <SegmentedControl
            aria-labelledby={openModeLabelId}
            value={formData.openMode}
            onValueChange={(openMode) => setFormData({ ...formData, openMode })}
            options={[
              { value: "tab", label: t("open_new_tab"), icon: <ExternalLink /> },
              { value: "inline", label: t("open_inline"), icon: <PanelRight /> },
            ]}
          />
        </div>

        <Switch
          label={t("show_on_mobile")}
          checked={formData.showOnMobile}
          onCheckedChange={(showOnMobile) => setFormData({ ...formData, showOnMobile })}
        />

        <div className="flex gap-2 justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="submit" size="sm">
            {isEditing ? t("update") : t("add")}
          </Button>
        </div>
      </Card>
    </form>
  );
}

/** An app's icon, name and address, the start of its row. */
function AppRowText({ icon: AppIcon, name, url }: { icon: ReturnType<typeof iconForName>; name: string; url: string }) {
  return (
    <>
      {AppIcon ? <AppIcon className="xs-ic flex-shrink-0" data-tone="muted" aria-hidden="true" /> : null}
      <div className="flex-1 min-w-0 flex flex-col">
        <Text weight="medium" truncate>{name}</Text>
        <Text size="xs" tone="muted" truncate dir="ltr" className="rtl:text-right">{url}</Text>
      </div>
    </>
  );
}

/** Where the app opens: in the page (info) or in a new tab (neutral). */
function OpenModeBadge({ inline }: { inline: boolean }) {
  const tApps = useTranslations("sidebar_apps");
  return (
    <Badge variant={inline ? "info" : "secondary"}>
      {inline ? tApps("inline_badge") : tApps("tab_badge")}
    </Badge>
  );
}

/**
 * Apps the administrator pinned for everyone (#931). Listed so users can see
 * where the extra rail entries come from, but with no edit or delete controls -
 * they live in the admin policy, not in the user's settings.
 */
function ManagedAppsSection() {
  const t = useTranslations("settings.sidebar_apps");
  const tApps = useTranslations("sidebar_apps");
  const managedApps = useManagedSidebarApps();

  if (managedApps.length === 0) return null;

  return (
    <SettingsSection id="managed-apps" title={t("managed_title")} description={t("managed_description")}>
      <div className="space-y-3">
        {managedApps.map((app) => {
          const AppIcon = iconForName(app.icon);
          return (
            <Card key={app.id} ground="sunken">
              <div className="flex items-center gap-3 p-3">
              <AppRowText icon={AppIcon} name={app.name} url={app.url} />
              <Badge variant="secondary">
                <Lock className="xs-ic" aria-hidden="true" />
                {tApps("managed_badge")}
              </Badge>
              <OpenModeBadge inline={app.openMode === "inline"} />
              </div>
            </Card>
          );
        })}
      </div>
    </SettingsSection>
  );
}

export function SidebarAppsSettings() {
  const t = useTranslations("settings.sidebar_apps");
  const tApps = useTranslations("sidebar_apps");
  const { sidebarApps, keepAppsLoaded, addSidebarApp, updateSidebarApp, removeSidebarApp, reorderSidebarApps, updateSetting } = useSettingsStore();
  const [editingApp, setEditingApp] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const { dialogProps: confirmDialogProps, confirm: confirmDialog } = useConfirmDialog();
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const draggedIndexRef = useRef<number | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  const handleAdd = useCallback((data: SidebarAppFormData) => {
    const id = `app-${generateUUID()}`;
    addSidebarApp({ id, ...data });
    setShowAddForm(false);
  }, [addSidebarApp]);

  const handleUpdate = useCallback((id: string, data: SidebarAppFormData) => {
    updateSidebarApp(id, data);
    setEditingApp(null);
  }, [updateSidebarApp]);

  const handleDelete = useCallback(async (app: SidebarApp) => {
    const confirmed = await confirmDialog({
      title: tApps("delete_confirm_title"),
      message: tApps("delete_confirm", { name: app.name }),
      confirmText: tApps("delete"),
      variant: 'destructive',
    });
    if (!confirmed) return;
    removeSidebarApp(app.id);
  }, [confirmDialog, tApps, removeSidebarApp]);

  const handleDragStart = useCallback((e: React.DragEvent, index: number) => {
    draggedIndexRef.current = index;
    setDraggingIndex(index);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(index));
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverIndex(index);
  }, []);

  // Dragging and the Move up / Move down buttons both end here.
  const moveApp = useCallback((fromIndex: number, dropIndex: number) => {
    if (fromIndex === dropIndex || dropIndex < 0 || dropIndex >= sidebarApps.length) return;
    const newApps = [...sidebarApps];
    const [moved] = newApps.splice(fromIndex, 1);
    newApps.splice(dropIndex, 0, moved);
    reorderSidebarApps(newApps);
  }, [sidebarApps, reorderSidebarApps]);

  const handleDrop = useCallback((e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    setDragOverIndex(null);
    setDraggingIndex(null);
    const fromIndex = draggedIndexRef.current;
    if (fromIndex === null) return;
    moveApp(fromIndex, dropIndex);
  }, [moveApp]);

  const handleDragEnd = useCallback(() => {
    draggedIndexRef.current = null;
    setDraggingIndex(null);
    setDragOverIndex(null);
  }, []);

  return (
    <>
      <SettingsSection id="sidebar-apps" title={t("title")} description={t("description")}>
        <div className="space-y-3">
          {sidebarApps.length === 0 && !showAddForm && (
            <Text as="p" tone="muted" className="py-4 text-center">{tApps("no_apps")}</Text>
          )}

          {sidebarApps.map((app, index) => {
            if (editingApp === app.id) {
              return (
                <AppForm
                  key={app.id}
                  app={app}
                  onSave={(data) => handleUpdate(app.id, data)}
                  onCancel={() => setEditingApp(null)}
                />
              );
            }

            const AppIcon = iconForName(app.icon);
            return (
              <SortableRow
                key={app.id}
                listItem={false}
                grip="pointer"
                dragging={draggingIndex === index}
                dropTarget={dragOverIndex === index && draggingIndex !== index}
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
              >
                <AppRowText icon={AppIcon} name={app.name} url={app.url} />
                <OpenModeBadge inline={app.openMode === "inline"} />
                <MoveButtons index={index} count={sidebarApps.length} name={app.name} onMove={moveApp} />
                <IconButton label={tApps("edit_app")} tone="muted" onClick={() => setEditingApp(app.id)}>
                  <Pencil />
                </IconButton>
                <IconButton label={tApps("delete")} tone="danger" onClick={() => handleDelete(app)}>
                  <Trash2 />
                </IconButton>
              </SortableRow>
            );
          })}

          {showAddForm && (
            <AppForm
              onSave={handleAdd}
              onCancel={() => setShowAddForm(false)}
            />
          )}

          {!showAddForm && !editingApp && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAddForm(true)}
              leadingIcon={<Plus />}
              className="w-full"
            >
              {tApps("add_new")}
            </Button>
          )}
        </div>

        <SettingItem advanced label={t("keep_loaded")} description={t("keep_loaded_description")}>
          <ToggleSwitch
            checked={keepAppsLoaded}
            onChange={(v) => updateSetting("keepAppsLoaded", v)}
          />
        </SettingItem>
      </SettingsSection>

      <ManagedAppsSection />

      <ConfirmDialog {...confirmDialogProps} />
    </>
  );
}
