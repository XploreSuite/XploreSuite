/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// XploreSuite: upstream's Stalwart Enterprise upsell dialog (trial and licence links) is removed by
// tools/strip-webui-enterprise.sh. This edition can never enable enterprise features, so there is
// nothing to offer: the component keeps its props, so callers are unchanged, and renders nothing.

interface EnterpriseUpsellProps {
  open: boolean;
  onClose: () => void;
}

export const EnterpriseUpsell: (props: EnterpriseUpsellProps) => null = () => null;
