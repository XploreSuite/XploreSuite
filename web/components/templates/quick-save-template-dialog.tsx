'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { validateTemplateName } from '@/lib/template-utils';

interface QuickSaveTemplateDialogProps {
  /** The name to start with: the message's subject. */
  defaultName: string;
  onSave: (name: string) => void;
  /** "Edit details…": the full template editor, with the name typed so far. */
  onEditDetails: (name: string) => void;
  onClose: () => void;
}

/**
 * "Save as template" from the composer: a name and Save. The full editor
 * (category, recipients, sending identity, favourite) is one click further,
 * behind "Edit details…"; it used to open straight away with nine fields.
 */
export function QuickSaveTemplateDialog({ defaultName, onSave, onEditDetails, onClose }: QuickSaveTemplateDialogProps) {
  const tComposer = useTranslations('email_composer');
  const tSend = useTranslations('compose_send');
  const tSettings = useTranslations('settings.templates');
  const tCommon = useTranslations('common');
  const fieldId = useId();
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const problem = validateTemplateName(name);
    if (problem) {
      setError(problem);
      return;
    }
    onSave(name.trim());
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={tComposer('save_as_template')}
      size="sm"
      dirty={name !== defaultName}
      testId="quick-save-template"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      footer={
        <>
          <Button type="button" variant="ghost" className="me-auto" onClick={() => onEditDetails(name)}>
            {tSend('template_edit_details')}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>{tCommon('cancel')}</Button>
          <Button type="submit" disabled={!name.trim()}>{tCommon('save')}</Button>
        </>
      }
    >
      <div className="mt-4">
        <Label htmlFor={fieldId}>{tSend('template_name')}</Label>
        <Input
          id={fieldId}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          className="mt-1"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          autoFocus
        />
        {error && (
          <Text as="p" id={`${fieldId}-error`} size="xs" tone="bad" className="mt-1">
            {tSettings(`validation.${error}`)}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
