// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite Logo: mark 141 (brand/dist/xploresuite/mark.svg, served by the app at
// /branding/xploresuite/mark.svg; one mark for light and dark surfaces) and the LIVE wordmark in Sora,
// "Xplore" 600 + "Suite" 400 (--xs-font-wordmark, --xs-wordmark-w1/-w2), never an image of text.
// The whole lockup is one image to assistive tech, named "XploreSuite" (or `label`).
// Look: styles/brand.css .xs-logo (the mock's .brand: 26px mark, Sora 16px, 8px gap).
//
//   <Logo />                              mark + wordmark, md (the top bar)
//   <Logo size="xl" />                    sign-in, About
//   <Logo markOnly size="sm" />           a collapsed bar, a favicon-sized place
//   <Logo surface="top" product="Admin" />  on the top bar's colours, with the area after a rule
//   <Logo href="/mail" />                 a link home (named by the lockup)
import * as React from "react";
import { cn } from "@/lib/cn";
import { withBasePath } from "@/lib/browser-navigation";

export const LOGO_MARK_PATH = "/branding/xploresuite/mark.svg";

export interface LogoProps extends Omit<React.HTMLAttributes<HTMLElement>, "children"> {
  size?: "sm" | "md" | "lg" | "xl";
  /** Only the mark (still named "XploreSuite"). */
  markOnly?: boolean;
  /** The colours of the surface it sits on: the top bar or the app rail (default: the text colour). */
  surface?: "top" | "rail";
  /** An area after the lockup ("Admin", "Mail"), after a thin rule. */
  product?: string;
  /** The accessible name (default "XploreSuite"; with a product: "XploreSuite Admin"). */
  label?: string;
  /** Render as a link. */
  href?: string;
  /** The mark's URL (a custom organisation mark from Admin › Appearance). */
  markSrc?: string;
}

/** The XploreSuite lockup. See the file header. */
export const Logo = React.forwardRef<HTMLElement, LogoProps>(
  ({ size = "md", markOnly, surface, product, label, href, markSrc, className, ...rest }, ref) => {
    const name = label ?? (product ? `XploreSuite ${product}` : "XploreSuite");
    const content = (
      <>
        {/* alt="": the lockup carries the name; the mark is decoration inside it */}
        <img className="xs-logo-mark" src={markSrc ?? withBasePath(LOGO_MARK_PATH)} alt="" aria-hidden="true" draggable={false} />
        {!markOnly && (
          <span className="xs-logo-wm" aria-hidden="true">
            <b>Xplore</b>Suite
          </span>
        )}
        {!markOnly && product ? (
          <span className="xs-logo-product" aria-hidden="true">
            {product}
          </span>
        ) : null}
      </>
    );
    const common = {
      "data-slot": "logo",
      "data-size": size,
      "data-surface": surface,
      "data-mark-only": markOnly ? "" : undefined,
      className: cn("xs-logo", className),
    };
    if (href) {
      return (
        <a ref={ref as React.Ref<HTMLAnchorElement>} href={href} aria-label={name} {...common} {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>
          {content}
        </a>
      );
    }
    return (
      <span ref={ref as React.Ref<HTMLSpanElement>} role="img" aria-label={name} {...common} {...rest}>
        {content}
      </span>
    );
  },
);
Logo.displayName = "Logo";
