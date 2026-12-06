// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: the product name as the live-text wordmark ("Xplore" + "Suite", styled by
// branding/xploresuite/xs-tokens.css) followed by the product ("Mail"). Generated values only.
import { XS_PRODUCT, XS_PRODUCT_SUFFIX, XS_WORDMARK_HTML } from "./xs-brand.generated";
import { cn } from "@/lib/utils";
import { Text } from "@/components/ui/text";

export function XsWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline gap-[0.3em]", className)} aria-label={XS_PRODUCT} role="img">
      <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: XS_WORDMARK_HTML }} />
      {XS_PRODUCT_SUFFIX && (
        <Text aria-hidden="true" tone="muted" weight="regular">
          {XS_PRODUCT_SUFFIX}
        </Text>
      )}
    </span>
  );
}
