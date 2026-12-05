// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * XploreSuite: Settings > About. The same facts as the shared "About & licences" dialog of the
 * header bar (brand/shell/xs-shell.js): product, AGPL source offer, "Powered by ibisOffice" and the
 * credits, read from the bar's tokens (brand/brand.json), so the two never disagree. The webmail's
 * own version line comes first; Bulwark Webmail and its MIT-licensed fork lineage are credited.
 */

import { useEffect, useState } from "react";
import { ExternalLink } from "@/components/icons";
import { XS_NAME, XS_PRODUCT, XS_VERSION } from "@/components/xploresuite/xs-brand.generated";
import { ReleaseStageBadge } from "@/components/xploresuite/release-stage-badge";

const GIT_COMMIT = process.env.NEXT_PUBLIC_GIT_COMMIT || "unknown";

interface Credit { name: string; role: string; license: string; url: string; note?: string }
interface ShellTokens { name: string; sourceUrl: string; credits: Credit[] }
interface Shell { tokens?: ShellTokens; openAbout?: () => void }

function shell(): Shell | undefined {
  return typeof window === "undefined" ? undefined : (window as { XploreSuiteShell?: Shell }).XploreSuiteShell;
}

function host(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

/** inDialog: drawn inside the top bar's About dialog, so without the button that opens that dialog. */
export function XsAbout({ inDialog = false }: { inDialog?: boolean } = {}) {
  const [tokens, setTokens] = useState<ShellTokens | null>(null);
  useEffect(() => {
    const t = shell()?.tokens;
    if (t && Array.isArray(t.credits)) setTokens(t);
  }, []);
  const name = tokens?.name || XS_NAME;

  return (
    <div data-testid="settings-about" className="space-y-4 px-3 py-2 text-sm">
      <div>
        <p className="font-medium text-foreground">{XS_PRODUCT}</p>
        <p className="text-xs text-muted-foreground">
          v{XS_VERSION} <span>({GIT_COMMIT})</span>
          <ReleaseStageBadge className="ms-1.5 align-middle" />
        </p>
      </div>
      <p className="text-muted-foreground">
        {name} is free software under the GNU Affero General Public License v3.
        {tokens?.sourceUrl && (
          <>
            {" "}Source code:{" "}
            <a href={tokens.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
              {host(tokens.sourceUrl)}
            </a>
          </>
        )}
      </p>
      <p className="text-muted-foreground">
        Documents, spreadsheets and presentations: Powered by ibisOffice (
        <a href="https://github.com/ibisjp/ibis-office" target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
          github.com/ibisjp/ibis-office
        </a>
        )
      </p>
      {tokens && (
        <section aria-labelledby="xs-about-credits">
          <h3 id="xs-about-credits" className="mb-2 text-sm font-medium text-foreground">Credits</h3>
          <ul className="space-y-1.5">
            {tokens.credits.map((c) => (
              <li key={c.name} className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{c.name}</span>
                {" "}· {c.role} · {c.license}
                {c.note ? ` · ${c.note}` : ""}
                {" "}·{" "}
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 hover:text-foreground">
                  {host(c.url)} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!inDialog && shell()?.openAbout && (
        <button
          type="button"
          onClick={() => shell()?.openAbout?.()}
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          About &amp; licences
        </button>
      )}
    </div>
  );
}
