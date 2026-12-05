// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// The suite bar's link (TopBar linkAs): the app's i18n Link, except under a section mount of the
// Stalwart bundle (/admin, /account), where the web app's routes are in another document: there a
// plain anchor to <home>/<locale><route> (lib/xploresuite/suite-href.ts). The server markup and the
// hydration pass use the Link, so both agree; the anchor takes over right after.
import * as React from "react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { crossMountHrefHere } from "@/lib/xploresuite/suite-href";

const noop = () => () => {};

export const SuiteLink = React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>(
  function SuiteLink({ href, ...rest }, ref) {
    const locale = useLocale();
    const cross = React.useSyncExternalStore(noop, () => crossMountHrefHere(href, locale), () => null);
    if (cross !== null) return <a ref={ref} href={cross} {...rest} />;
    return <Link ref={ref} href={href as never} {...rest} />;
  },
);
