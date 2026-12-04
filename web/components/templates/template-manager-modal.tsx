'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileText, Pencil, Trash2, Star, Copy, CopyPlus, Search, Eye } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { Card } from '@/components/ui/card';
import { Tag } from '@/components/ui/status-pill';
import { TabStrip, TabButton, TabPanel, TabsCount } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { useConfirmDialog } from '@/hooks/use-confirm-dialog';
import { useDiscardChanges } from '@/components/settings/use-discard-changes';
import { TemplateForm } from './template-form';
import { TemplateBodyPreview } from './template-body-preview';
import { useTemplateSources } from '@/hooks/use-template-sources';
import { useTemplateSourceActions, type TemplateSaveResult } from '@/hooks/use-template-source-actions';
import { OrgLockedNote } from '@/components/settings/org-locked-note';
import { filterTemplates } from '@/lib/template-utils';
import { PERSONAL_SOURCE, type TemplateSource } from '@/lib/templates/template-sources';
import { refreshAccountTemplates, resolveAccountId } from '@/lib/templates/personal-templates';
import { refreshTeamTemplates } from '@/lib/templates/team-templates';
import type { EmailTemplate } from '@/lib/template-types';

interface TemplateManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The signed-in account whose templates are managed; the active one when left out. */
  accountId?: string | null;
}

type TemplateData = Omit<EmailTemplate, 'id' | 'createdAt' | 'updatedAt'>;

const PANEL_ID = 'template-source-panel';
/** The list's panel: a tab panel under the tabs, a plain block when there is one list. */
function SourcePanel({ labelledBy, ...props }: React.HTMLAttributes<HTMLDivElement> & { labelledBy?: string }) {
  return labelledBy ? <TabPanel labelledBy={labelledBy} {...props} /> : <div {...props} />;
}
const tabId = (key: string) => `template-source-tab-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

export function TemplateManagerModal({ isOpen, onClose, accountId }: TemplateManagerModalProps) {
  const t = useTranslations('templates');
  const tSettings = useTranslations('settings.templates');
  const tCommon = useTranslations('common');
  const tOrg = useTranslations('org_templates');

  const { sources, personalHidden } = useTemplateSources(accountId);
  const actions = useTemplateSourceActions(accountId);

  const [selectedKey, setSelectedKey] = useState<string>(PERSONAL_SOURCE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirmDiscard, discardDialog } = useDiscardChanges();
  const { dialogProps: deleteDialogProps, confirm: confirmDelete } = useConfirmDialog();

  const source: TemplateSource | undefined = sources.find((s) => s.key === selectedKey) ?? sources[0];
  const personal = sources.find((s) => s.kind === 'personal');
  const formOpen = isCreating || !!editingId;

  const closeForm = () => {
    setIsCreating(false);
    setEditingId(null);
    setFormDirty(false);
    setError(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    refreshAccountTemplates(accountId);
    const id = resolveAccountId(accountId);
    if (id) refreshTeamTemplates(id);
  }, [isOpen, accountId]);

  // Escape, the X and Cancel ask first while the form holds changes (R5).
  const requestClose = async () => {
    if (!(await confirmDiscard(formDirty))) return;
    closeForm();
    onClose();
  };
  const requestCloseForm = async () => {
    if (!(await confirmDiscard(formDirty))) return;
    closeForm();
  };

  const selectSource = (key: string) => {
    setSelectedKey(key);
    closeForm();
    setPreviewId(null);
  };

  const sourceTitle = (s: TemplateSource) =>
    s.kind === 'organisation' ? tOrg('section_organisation')
      : s.kind === 'team' ? (s.name ?? '')
        : tOrg('section_personal');

  const errorText = (result: TemplateSaveResult) =>
    result === 'too-large' ? tOrg('save_failed_too_large')
      : result === 'no-room' ? tOrg('save_failed_no_room')
        : result === 'forbidden' ? tOrg('save_failed_forbidden')
          : result === 'conflict' ? tOrg('save_failed_conflict')
            : tOrg('save_failed');

  // A failed save keeps the form open with what the user typed.
  const run = async (step: () => Promise<TemplateSaveResult>, after: () => void) => {
    setBusy(true);
    setError(null);
    try {
      const result = await step();
      if (result === 'ok') after();
      else setError(errorText(result));
    } finally {
      setBusy(false);
    }
  };

  const handleSave = (data: TemplateData) => {
    if (!source?.editable) return;
    if (editingId) void run(() => actions.update(source, editingId, data), closeForm);
    else void run(() => actions.add(source, data), closeForm);
  };

  const handleDelete = async (template: EmailTemplate) => {
    if (!source?.editable) return;
    const ok = await confirmDelete({
      title: t('delete_title'),
      message: t('delete_message', { name: template.name }),
      confirmText: tCommon('delete'),
      cancelText: tCommon('cancel'),
      variant: 'destructive',
    });
    if (ok) await run(() => actions.remove(source, template.id), () => {});
  };

  const templates = source?.templates ?? [];
  const filtered = searchQuery ? filterTemplates(templates, searchQuery) : templates;
  const editable = !!source?.editable;
  const isPersonal = source?.kind === 'personal';
  const showTabs = sources.length > 1 || personalHidden;

  let note: React.ReactNode = null;
  if (source?.kind === 'organisation') {
    note = <Text as="p" size="xs" tone="muted">{tOrg('organisation_note')}</Text>;
  } else if (source?.kind === 'team') {
    note = source.locked
      ? <OrgLockedNote />
      : <Text as="p" size="xs" tone="muted">{source.editable ? tOrg('team_note', { name: source.name ?? '' }) : tOrg('team_read_only')}</Text>;
  }

  return (
    <>
      <Dialog
        isOpen={isOpen}
        onClose={() => void requestClose()}
        title={tSettings('title')}
        size="lg"
        dirty={formDirty}
        testId="template-manager"
      >
        {/* The mail shortcuts behind the dialog must not see its keys. */}
        <div className="pt-3" onKeyDown={(e) => e.stopPropagation()}>
        {showTabs && (
          <TabStrip
            aria-label={tOrg('sources_label')}
            size="sm"
            className="flex-wrap mb-3"
            data-testid="template-sources"
          >
            {sources.map((s) => (
              <TabButton
                key={s.key}
                id={tabId(s.key)}
                selected={s.key === source?.key}
                controls={PANEL_ID}
                data-testid={`template-source-tab-${s.kind}`}
                onClick={() => selectSource(s.key)}
                className="max-w-full"
              >
                <span className="truncate">{sourceTitle(s)}</span> <TabsCount>{s.templates.length}</TabsCount>
              </TabButton>
            ))}
          </TabStrip>
        )}

        <SourcePanel id={PANEL_ID} labelledBy={showTabs && source ? tabId(source.key) : undefined}>
        {note && <div className="mb-4" data-testid="template-source-note">{note}</div>}

        {!source && (
          <EmptyState icon={FileText} title={tSettings('no_templates')} />
        )}

        {source && !formOpen && (
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="flex-1 min-w-40 relative">
              <Search className="xs-ic absolute start-3 top-1/2 -translate-y-1/2" data-size="sm" data-tone="muted" aria-hidden />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('search_placeholder')}
                aria-label={t('search_placeholder')}
                className="ps-9"
              />
            </div>
            {editable && (
              <Button onClick={() => { setIsCreating(true); setError(null); }} size="sm">
                {tSettings('add')}
              </Button>
            )}
          </div>
        )}

        {error && (
          <Text as="p" role="alert" size="sm" tone="bad" className="mb-3" data-testid="template-save-error">{error}</Text>
        )}

        {editable && isCreating && (
          <Card ground="sunken" className="mb-6 p-4">
            <Text as="h3" size="sm" weight="semibold" className="mb-4">{tSettings('add')}</Text>
            <TemplateForm
              categorySource={templates}
              shared={!isPersonal}
              busy={busy}
              onSave={handleSave}
              onCancel={() => void requestCloseForm()}
              onDirtyChange={setFormDirty}
            />
          </Card>
        )}

        {editable && editingId && (
          <Card ground="sunken" className="mb-6 p-4">
            <Text as="h3" size="sm" weight="semibold" className="mb-4">{tSettings('edit')}</Text>
            <TemplateForm
              template={templates.find((tpl) => tpl.id === editingId)}
              categorySource={templates}
              shared={!isPersonal}
              busy={busy}
              onSave={handleSave}
              onCancel={() => void requestCloseForm()}
              onDirtyChange={setFormDirty}
            />
          </Card>
        )}

        <div className="space-y-2">
          {source && filtered.map((template) => (
            <Card key={template.id} data-testid="template-row">
              <div className="flex flex-wrap items-center gap-2 p-3 sm:flex-nowrap sm:gap-3">
                {isPersonal && (
                  <IconButton
                    label={tSettings('favorite')}
                    aria-pressed={!!template.isFavorite}
                    onClick={() => void actions.toggleFavorite(source, template.id)}
                    className="flex-shrink-0 -ms-1.5"
                  >
                    <Star
                      className="xs-ic"
                      data-size="sm"
                      data-tone={template.isFavorite ? 'warn' : 'muted'}
                      data-fill={template.isFavorite ? '' : undefined}
                      aria-hidden
                    />
                  </IconButton>
                )}

                {/* On a phone the actions go under the name instead of squeezing it. */}
                <div className="flex-1 min-w-0 max-sm:basis-[calc(100%-3rem)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Text as="p" size="sm" weight="medium" tone="default" truncate dir="auto" title={template.name}>
                      {template.name}
                    </Text>
                    {template.category && (
                      <Tag className="flex-shrink-0 max-w-[40%] truncate">
                        {template.category}
                      </Tag>
                    )}
                  </div>
                  {template.subject && (
                    <Text as="p" size="xs" tone="muted" truncate className="mt-0.5" dir="auto" title={template.subject}>
                      {template.subject}
                    </Text>
                  )}
                  {isPersonal && actions.localOnly[template.id] && (
                    <Text as="p" size="xs" tone="warn" className="mt-1" data-testid="template-local-only">
                      {actions.localOnly[template.id] === 'too-large' ? tOrg('local_only_too_large') : tOrg('local_only_no_room')}
                    </Text>
                  )}
                </div>

                <div className="flex items-center gap-1 flex-shrink-0 max-sm:ms-auto">
                  {editable ? (
                    <>
                      <IconButton
                        label={tSettings('edit')}
                        onClick={() => { setEditingId(template.id); setIsCreating(false); setError(null); }}
                        disabled={formOpen}
                        className="pointer-coarse:h-11 pointer-coarse:w-11"
                      >
                        <Pencil />
                      </IconButton>
                      <IconButton
                        label={t('duplicate')}
                        onClick={() => void run(() => actions.duplicate(source, template.id, t('copy_suffix')), () => {})}
                        disabled={formOpen || busy}
                        className="pointer-coarse:h-11 pointer-coarse:w-11"
                      >
                        <CopyPlus />
                      </IconButton>
                      <IconButton
                        label={tCommon('delete')}
                        onClick={() => void handleDelete(template)}
                        disabled={formOpen || busy}
                        className="pointer-coarse:h-11 pointer-coarse:w-11"
                      >
                        <Trash2 />
                      </IconButton>
                    </>
                  ) : (
                    <>
                      <IconButton
                        label={t('preview')}
                        onClick={() => setPreviewId(previewId === template.id ? null : template.id)}
                        aria-expanded={previewId === template.id}
                        className="pointer-coarse:h-11 pointer-coarse:w-11"
                      >
                        <Eye />
                      </IconButton>
                      {personal?.editable && (
                        <IconButton
                          label={tOrg('copy_to_personal')}
                          onClick={() => void run(() => actions.copyToPersonal(template), () => {})}
                          disabled={busy}
                          className="pointer-coarse:h-11 pointer-coarse:w-11"
                        >
                          <Copy />
                        </IconButton>
                      )}
                    </>
                  )}
                </div>
              </div>
              {previewId === template.id && (
                <div className="border-t px-3 py-2" data-testid="template-preview">
                  <TemplateBodyPreview template={template} />
                </div>
              )}
            </Card>
          ))}

          {source && filtered.length === 0 && !isCreating && (
            <EmptyState
              icon={FileText}
              title={searchQuery ? t('no_results') : tSettings('no_templates')}
              actions={searchQuery || !editable ? undefined : (
                <Button size="sm" onClick={() => { setIsCreating(true); setError(null); }}>{tSettings('add')}</Button>
              )}
            />
          )}
        </div>

        {isPersonal && actions.storedInAccount && (
          <Text as="p" size="xs" tone="muted" className="mt-4" data-testid="template-storage-note">{tOrg('personal_in_account')}</Text>
        )}
        </SourcePanel>
        </div>
      </Dialog>
      {discardDialog}
      <ConfirmDialog {...deleteDialogProps} />
    </>
  );
}
