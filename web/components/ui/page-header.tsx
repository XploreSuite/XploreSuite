// SPDX-License-Identifier: AGPL-3.0-only
// PageHeader: the heading of a list or a page (styles/shell.css .xs-page-hd; the mock's .lh: "Inbox"
// in the display face, the count pill, actions at the end). size "list" follows the theme's list
// heading (Crisp Grid: small capitals), size "page" is a page title. An optional back button and a
// breadcrumb trail come before the title.
import * as React from "react";
import { ArrowLeft as IconArrowLeft } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface PageHeaderCrumb {
  label: string;
  href?: string;
}

export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  /** A number in the count pill (12 unread, 248 contacts). */
  count?: number;
  /** The accessible name of the count ("12 unread"); default the number. */
  countLabel?: string;
  /** Buttons at the end (filter, sort, new). */
  actions?: React.ReactNode;
  /** A back button before the title. */
  onBack?: () => void;
  backLabel?: string;
  /** The trail above the title (the last crumb is the page itself and is not listed). */
  breadcrumb?: PageHeaderCrumb[];
  /** Any element in the leading slot instead of the back button. */
  lead?: React.ReactNode;
  size?: "list" | "page";
  /** Heading level of the title (default 1 for page, 2 for list). */
  level?: 1 | 2 | 3;
}

export const PageHeader = React.forwardRef<HTMLElement, PageHeaderProps>(function PageHeader(
  { title, count, countLabel, actions, onBack, backLabel = "Back", breadcrumb, lead, size = "list", level, className, ...rest },
  ref,
) {
  const H = `h${level ?? (size === "page" ? 1 : 2)}` as "h1" | "h2" | "h3";
  return (
    <header ref={ref} className={cn("xs-page-hd", className)} data-size={size} {...rest}>
      {lead || onBack ? (
        <div className="xs-page-hd-lead">
          {lead ?? (
            <button type="button" className="xs-icon-btn" data-size="sm" aria-label={backLabel} title={backLabel} onClick={onBack}>
              <IconArrowLeft className="xs-ic" data-flip-rtl="" aria-hidden />
            </button>
          )}
        </div>
      ) : null}
      <div className="xs-page-hd-titles">
        {breadcrumb?.length ? (
          <nav aria-label="Breadcrumb">
            <ol className="xs-page-hd-crumbs">
              {breadcrumb.map((c, i) => (
                <li key={`${i}-${c.label}`}>{c.href ? <a href={c.href}>{c.label}</a> : c.label}</li>
              ))}
            </ol>
          </nav>
        ) : null}
        <H className="xs-page-hd-title">{title}</H>
      </div>
      {count !== undefined ? (
        <span className="xs-count">
          <span aria-hidden={countLabel ? true : undefined}>{count.toLocaleString("en-IN")}</span>
          {countLabel ? <span className="xs-sr">{countLabel}</span> : null}
        </span>
      ) : null}
      {actions ? <div className="xs-page-hd-actions">{actions}</div> : null}
    </header>
  );
});
