/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId } from 'react';
import { useTranslation } from '@admin/i18n';
import { Filter, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { XS_NS } from '@admin/features/xsDashboard/xsI18n';
import { EMPTY_FILTERS, invalidTypeEntries, isTraceLevel, sameFilters, type TraceFilters } from '../filters';

const ANY_LEVEL = 'any';

interface TraceFilterFormProps {
  draft: TraceFilters;
  applied: TraceFilters;
  live: boolean;
  onChange: (filters: TraceFilters) => void;
  onApply: (filters: TraceFilters) => void;
}

export function TraceFilterForm({ draft, applied, live, onChange, onApply }: TraceFilterFormProps) {
  const { t } = useTranslation(XS_NS);
  const ids = {
    types: useId(),
    level: useId(),
    account: useId(),
    ip: useId(),
    q: useId(),
    typesError: useId(),
    hint: useId(),
  };
  const invalid = invalidTypeEntries(draft.types);
  const changed = !sameFilters(draft, applied);
  const set = (patch: Partial<TraceFilters>) => onChange({ ...draft, ...patch });

  return (
    <form
      aria-label={t('xsTrace.filters.label')}
      className="tile space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid.length === 0) onApply(draft);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_2fr]">
        <div className="space-y-1">
          <Label htmlFor={ids.types}>{t('xsTrace.filters.types')}</Label>
          <Input
            id={ids.types}
            value={draft.types}
            onChange={(e) => set({ types: e.target.value })}
            placeholder={t('xsTrace.filters.typesPlaceholder')}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid.length > 0 || undefined}
            aria-describedby={invalid.length > 0 ? ids.typesError : undefined}
          />
          {invalid.length > 0 && (
            <p id={ids.typesError} className="text-xs text-destructive">
              {t('xsTrace.filters.typesInvalid', { entries: invalid.join(', ') })}
            </p>
          )}
        </div>
        <div className="space-y-1">
          <Label htmlFor={ids.level}>{t('xsTrace.filters.level')}</Label>
          <Select
            value={draft.level || ANY_LEVEL}
            onValueChange={(value) => set({ level: isTraceLevel(value) ? value : '' })}
          >
            <SelectTrigger id={ids.level}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY_LEVEL}>{t('xsTrace.filters.levelAny')}</SelectItem>
              <SelectItem value="warn">{t('xsTrace.filters.levelWarn')}</SelectItem>
              <SelectItem value="error">{t('xsTrace.filters.levelError')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={ids.account}>{t('xsTrace.filters.account')}</Label>
          <Input
            id={ids.account}
            value={draft.account}
            onChange={(e) => set({ account: e.target.value })}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={ids.ip}>{t('xsTrace.filters.ip')}</Label>
          <Input
            id={ids.ip}
            value={draft.ip}
            onChange={(e) => set({ ip: e.target.value })}
            placeholder={t('xsTrace.filters.ipPlaceholder')}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={ids.q}>{t('xsTrace.filters.q')}</Label>
          <Input id={ids.q} value={draft.q} onChange={(e) => set({ q: e.target.value })} autoComplete="off" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!changed || invalid.length > 0} aria-describedby={ids.hint}>
          <Filter aria-hidden="true" />
          {t('xsTrace.filters.apply')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={sameFilters(draft, EMPTY_FILTERS) && sameFilters(applied, EMPTY_FILTERS)}
          onClick={() => {
            onChange(EMPTY_FILTERS);
            if (!sameFilters(applied, EMPTY_FILTERS)) onApply(EMPTY_FILTERS);
          }}
        >
          <X aria-hidden="true" />
          {t('xsTrace.filters.reset')}
        </Button>
        <p id={ids.hint} className="text-xs text-muted-foreground">
          {changed
            ? live
              ? t('xsTrace.filters.pendingLive')
              : t('xsTrace.filters.pending')
            : t('xsTrace.filters.serverSide')}
        </p>
      </div>
    </form>
  );
}
