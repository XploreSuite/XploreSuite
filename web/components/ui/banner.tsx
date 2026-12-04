// SPDX-License-Identifier: AGPL-3.0-only
"use client";

// XploreSuite Banner / Callout: a message in the page's flow (it covers nothing). Look:
// styles/overlays.css .xs-banner, the theme's status pairs (--xs-c-ok/warn/bad-bg/-fg; info and tip
// in the selection tint). Two layouts:
//   bar      a full-width strip above a list (the first-start notice, "install the app", offline);
//   callout  a card in the content (the welcome tips, a note on a settings page).
//
//   <Banner variant="warning" title="Storage almost full" actions={<Button size="sm">Free up space</Button>}
//     onDismiss={() => hide()}>Kovalam Spice has used 9.2 GB of 10 GB.</Banner>
//   <Callout variant="tip" title="Tip">Press / to search.</Callout>
//
// A banner does not announce itself: pass role="status" (or "alert" for an error that appears
// while the user works) when it shows up as a result of something the user did.
import type { HTMLAttributes, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, AlertTriangle, CheckCircle, Info, Lightbulb, X } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/cn";

export type BannerVariant = "info" | "success" | "warning" | "danger" | "tip" | "neutral";

export interface BannerProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  variant?: BannerVariant;
  /** bar: a strip above a list (default); callout: a card in the content. */
  layout?: "bar" | "callout";
  title?: ReactNode;
  children?: ReactNode;
  /** In place of the variant's icon; false for none. */
  icon?: ReactNode | false;
  /** Buttons (size sm in a bar, at the end; under the text in a callout). */
  actions?: ReactNode;
  /** Shows the close X. Called by it; the caller hides the banner. */
  onDismiss?: () => void;
  /** The close X's name. Default: the translated "Close". */
  dismissLabel?: string;
  /** Collapsing away (fades and folds; the caller unmounts it on transitionend). */
  dismissed?: boolean;
  /** Extra classes for the text (e.g. truncate for a one-line bar). */
  textClassName?: string;
  /** The text's tooltip (a cut one-line bar shows it whole on hover). */
  textTitle?: string;
}

const ICONS: Record<BannerVariant, typeof Info> = {
  info: Info,
  success: CheckCircle,
  warning: AlertTriangle,
  danger: AlertCircle,
  tip: Lightbulb,
  neutral: Info,
};

export function Banner({
  variant = "info",
  layout = "bar",
  title,
  children,
  icon,
  actions,
  onDismiss,
  dismissLabel,
  dismissed = false,
  textClassName,
  textTitle,
  className,
  ...rest
}: BannerProps) {
  const tCommon = useTranslations("common");
  const Icon = ICONS[variant];
  return (
    <div
      {...rest}
      className={cn("xs-banner", className)}
      data-variant={variant}
      data-layout={layout}
      data-dismissed={dismissed ? "" : undefined}
    >
      {icon !== false && <span className="xs-banner-ic" aria-hidden="true">{icon ?? <Icon />}</span>}
      <div className="xs-banner-main">
        {title ? (layout === "callout" ? <h3 className="xs-banner-title">{title}</h3> : <strong className="xs-banner-title">{title}</strong>) : null}
        {children != null && (
          <div className={cn("xs-banner-text", textClassName)} title={textTitle}>
            {children}
          </div>
        )}
        {layout === "callout" && actions ? <div className="xs-banner-actions">{actions}</div> : null}
      </div>
      {layout === "bar" && actions ? <div className="xs-banner-actions">{actions}</div> : null}
      {onDismiss && (
        <IconButton label={dismissLabel ?? tCommon("close")} size="icon-sm" onClick={onDismiss} className="xs-banner-x">
          <X className="xs-ic" />
        </IconButton>
      )}
    </div>
  );
}

/** A Banner drawn as a card in the content. */
export function Callout(props: BannerProps) {
  return <Banner layout="callout" {...props} />;
}
