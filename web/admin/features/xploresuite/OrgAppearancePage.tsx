// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: Organisation > Appearance. The theme everyone gets until they pick their own,
// and an optional lock that makes it everyone's theme. Stored in the registry singleton
// x:XsAppearance; users read it through /api/xploresuite/appearance. The contract is in
// web/lib/xploresuite/org-appearance.ts. Shown for the x:XsAppearance singleton view
// (extensions/pages.ts) once the server's schema offers it.
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@admin/i18n';
import type { PageProps } from '@admin/extensions/types';
import { jmapGetOne, jmapSet } from '@admin/services/jmap/client';
import { JmapMethodError } from '@admin/services/errors';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { AlertTriangle, Lock } from '@/components/icons';
import { XS_THEMES } from '@/components/ui/theme/themes.generated';
import { ORG_APPEARANCE_OBJECT, parseOrgAppearance, type OrgAppearance } from '@/lib/xploresuite/org-appearance';

const PRODUCT_DEFAULT = '__product_default__';
const queryKey = ['xploresuite', 'org-appearance'] as const;

/** The server has no x:XsAppearance (older or upstream schema): not an error the admin can fix here. */
export function isUnsupported(error: unknown): boolean {
  return error instanceof JmapMethodError && (error.type === 'unknownMethod' || error.type === 'unknownDataType' || error.type === 'accountNotSupportedByMethod');
}

export function OrgAppearancePage(_props: Partial<PageProps>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => parseOrgAppearance(await jmapGetOne(ORG_APPEARANCE_OBJECT, 'singleton', undefined, { signal })),
    retry: (count, error) => !isUnsupported(error) && count < 2,
  });
  const [draft, setDraft] = useState<OrgAppearance | null>(null);
  useEffect(() => {
    if (query.data) setDraft(query.data);
  }, [query.data]);

  const save = useMutation({
    mutationFn: async (value: OrgAppearance) => {
      const result = await jmapSet(ORG_APPEARANCE_OBJECT, {
        update: { singleton: { defaultTheme: value.defaultTheme, lockTheme: value.lockTheme } },
      });
      const failed = result.notUpdated?.singleton;
      if (failed) throw new Error(failed.description ?? failed.type);
      return value;
    },
    onSuccess: (value) => queryClient.setQueryData(queryKey, value),
  });

  if (query.isPending) {
    return (
      <p role="status" className="p-6 text-sm text-(--xs-c-muted)">
        {t('xsAppearance.loading', 'Loading the organisation appearance…')}
      </p>
    );
  }
  if (query.isError) {
    const unsupported = isUnsupported(query.error);
    return (
      <div role="alert" className="m-6 flex items-start gap-3 rounded-(--xs-r-card) bg-(--xs-c-warn-bg) p-4 text-sm text-(--xs-c-text)">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-(--xs-c-warn-fg)" aria-hidden="true" />
        <div className="space-y-2">
          <p>
            {unsupported
              ? t('xsAppearance.unsupported', 'This server does not offer an organisation appearance yet. Each user keeps their own theme.')
              : t('xsAppearance.loadFailed', 'The organisation appearance could not be loaded: {{error}}', { error: String((query.error as Error).message) })}
          </p>
          {!unsupported && (
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              {t('xsAppearance.retry', 'Try again')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const value = draft ?? query.data;
  const dirty = value.defaultTheme !== query.data.defaultTheme || value.lockTheme !== query.data.lockTheme;
  const setTheme = (id: string) => {
    const defaultTheme = id === PRODUCT_DEFAULT ? null : parseOrgAppearance({ defaultTheme: id }).defaultTheme;
    setDraft({ defaultTheme, lockTheme: defaultTheme ? value.lockTheme : false });
    save.reset();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-xl">{t('xsAppearance.title', 'Appearance')}</h1>
        <p className="text-sm text-(--xs-c-muted)">
          {t('xsAppearance.description', 'The theme of the mail, calendar, contacts, files, office and admin apps for everyone in the organisation.')}
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>{t('xsAppearance.defaultTheme', 'Organisation theme')}</CardTitle>
          <CardDescription>
            {t('xsAppearance.defaultThemeHint', 'Everyone who has not picked a theme in Settings > Appearance sees this one.')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="xs-org-theme">{t('xsAppearance.theme', 'Theme')}</Label>
            <Select value={value.defaultTheme ?? PRODUCT_DEFAULT} onValueChange={setTheme}>
              <SelectTrigger id="xs-org-theme" className="max-w-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={PRODUCT_DEFAULT}>{t('xsAppearance.productDefault', 'Product default (Calm Indigo)')}</SelectItem>
                {XS_THEMES.map((theme) => (
                  <SelectItem key={theme.id} value={theme.id}>
                    {theme.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-start gap-3">
            <Switch
              id="xs-org-lock"
              checked={value.lockTheme}
              disabled={!value.defaultTheme}
              onCheckedChange={(lockTheme) => {
                setDraft({ ...value, lockTheme });
                save.reset();
              }}
              aria-describedby="xs-org-lock-hint"
            />
            <div className="space-y-1">
              <Label htmlFor="xs-org-lock" className="flex items-center gap-1.5">
                <Lock className="size-3.5" aria-hidden="true" />
                {t('xsAppearance.lock', 'Lock the theme')}
              </Label>
              <p id="xs-org-lock-hint" className="text-xs text-(--xs-c-muted)">
                {value.defaultTheme
                  ? t('xsAppearance.lockHint', 'Users see the organisation theme and cannot pick another. They can still switch between light and dark.')
                  : t('xsAppearance.lockNeedsTheme', 'Choose an organisation theme to lock it.')}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => save.mutate(value)} disabled={!dirty || save.isPending}>
          {save.isPending ? t('xsAppearance.saving', 'Saving…') : t('xsAppearance.save', 'Save')}
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setDraft(query.data)} disabled={save.isPending}>
            {t('xsAppearance.discard', 'Discard changes')}
          </Button>
        )}
        <span role="status" aria-live="polite" className="text-sm">
          {save.isSuccess && !dirty && <span className="text-(--xs-c-ok-fg)">{t('xsAppearance.saved', 'Saved. Users get the new theme the next time they open or return to the app.')}</span>}
          {save.isError && (
            <span className="text-(--xs-c-bad-fg)">
              {t('xsAppearance.saveFailed', 'Not saved: {{error}}', { error: (save.error as Error).message })}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
