/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { useId, type ReactNode } from 'react';
import { useIsCommunity } from '@admin/hooks/usePermissions';
import {
  FieldScopeContext,
  FormContext,
  useFieldScope,
  type FieldScope,
  type FormContextValue,
  type FormMode,
} from '@admin/components/forms/formContext';
import type { Schema } from '@admin/types/schema';

interface FormProviderProps {
  schema: Schema;
  mode?: FormMode;
  readOnly?: boolean;
  hideEnterprise?: boolean;
  recordLabel?: string;
  baseline?: unknown;
  tenantId?: string | null;
  children: ReactNode;
}

export function FormProvider({
  schema,
  mode = 'edit',
  readOnly = false,
  hideEnterprise = true, // XploreSuite: no enterprise edition, hide its fields
  recordLabel = '',
  baseline = null,
  tenantId = null,
  children,
}: FormProviderProps) {
  const isCommunity = useIsCommunity();
  const idPrefix = `f${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const value: FormContextValue = {
    schema,
    mode,
    readOnly,
    hideEnterprise,
    isCommunity,
    idPrefix,
    recordLabel,
    baseline,
    tenantId,
  };
  const scope: FieldScope = { path: [], readOnly };
  return (
    <FormContext.Provider value={value}>
      <FieldScopeContext.Provider value={scope}>{children}</FieldScopeContext.Provider>
    </FormContext.Provider>
  );
}

export function FieldScopeProvider({
  name,
  readOnly,
  children,
}: {
  name: string;
  readOnly: boolean;
  children: ReactNode;
}) {
  const outer = useFieldScope();
  const scope: FieldScope = { path: [...outer.path, name], readOnly };
  return <FieldScopeContext.Provider value={scope}>{children}</FieldScopeContext.Provider>;
}
