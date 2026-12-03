/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { createElement } from 'react';
import { Circle, type AppIcon as LucideIcon } from '@/components/icons';
// XploreSuite: schema icon names resolve through the app's one icon set (web/components/icons/schema-icons.ts).
import { schemaIcon, schemaIconKey } from '@/components/icons/schema-icons';

const warned = new Set<string>();

interface DynamicIconProps {
  name: string;
  className?: string;
  fallback?: LucideIcon;
}

export function DynamicIcon({ name, className, fallback = Circle }: DynamicIconProps) {
  const key = schemaIconKey(name);
  const icon = schemaIcon(name);
  if (!icon && process.env.NODE_ENV !== 'production' /* XploreSuite: was import.meta.env.DEV */ && !warned.has(key)) {
    warned.add(key);
    console.warn(`Unknown icon name "${name}": add it to web/components/icons/schema-icons.ts`);
  }
  return createElement(icon ?? fallback, { 'aria-hidden': true, className });
}
