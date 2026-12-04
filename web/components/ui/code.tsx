// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface CodeProps extends React.HTMLAttributes<HTMLElement> {
  /** A block of source (message headers, a filter script) instead of an inline code. */
  block?: boolean;
}

/**
 * Code in the theme's mono font (styles/base.css): inline `.xs-code`, or with `block` a `<pre>`
 * `.xs-codeblock` that wraps long lines. For a single mono value in running text use `<Text mono>`.
 */
const Code = React.forwardRef<HTMLElement, CodeProps>(function Code({ block, className, ...props }, ref) {
  if (block) {
    return <pre ref={ref as React.Ref<HTMLPreElement>} data-slot="code" className={cn("xs-codeblock", className)} {...props} />;
  }
  return <code ref={ref} data-slot="code" className={cn("xs-code", className)} {...props} />;
});

export { Code };
