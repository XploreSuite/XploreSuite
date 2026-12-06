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
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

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
    <Text as="div" size="md" data-testid="settings-about" className="space-y-4 px-3 py-2">
      <div>
        <Text as="p" tone="default" weight="medium">{XS_PRODUCT}</Text>
        <Text as="p" size="xs" tone="muted">
          v{XS_VERSION} <span>({GIT_COMMIT})</span>
          <ReleaseStageBadge className="ms-1.5 align-middle" />
        </Text>
      </div>
      <Text as="p" tone="muted">
        {name} is free software under the GNU Affero General Public License v3.
        {tokens?.sourceUrl && (
          <>
            {" "}Source code:{" "}
            <a href={tokens.sourceUrl} target="_blank" rel="noopener noreferrer" className="xs-link">
              {host(tokens.sourceUrl)}
            </a>
          </>
        )}
      </Text>
      <Text as="p" tone="muted">
        Documents, spreadsheets and presentations: Powered by ibisOffice (
        <a href="https://github.com/ibisjp/ibis-office" target="_blank" rel="noopener noreferrer" className="xs-link">
          github.com/ibisjp/ibis-office
        </a>
        )
      </Text>
      {tokens && (
        <section aria-labelledby="xs-about-credits">
          <Text as="h3" id="xs-about-credits" size="md" tone="default" weight="semibold" className="mb-2">Credits</Text>
          <ul className="space-y-1.5">
            {tokens.credits.map((c) => (
              <Text as="li" key={c.name} size="xs" tone="muted">
                <Text tone="default" weight="medium">{c.name}</Text>
                {" "}· {c.role} · {c.license}
                {c.note ? ` · ${c.note}` : ""}
                {" "}·{" "}
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="xs-link inline-flex items-center gap-0.5">
                  {host(c.url)} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </Text>
            ))}
          </ul>
        </section>
      )}
      {!inDialog && shell()?.openAbout && (
        <Button type="button" variant="secondary" size="sm" onClick={() => shell()?.openAbout?.()}>
          About &amp; licences
        </Button>
      )}
    </Text>
  );
}
