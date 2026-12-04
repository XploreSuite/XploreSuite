"use client";
// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: one sign-in page for the whole product. In the Lite build for
// Stalwart the login route has no credential form of its own: it sends the
// browser straight to Stalwart's OAuth authorization page (authorization code
// + PKCE, the same flow and sessionStorage hand-over as startLiteOAuth in
// app/(main)/[locale]/login/page.tsx, so /auth/callback finishes it unchanged).
// The endpoints come from the server's own metadata, so no account name is
// asked first. An address handed over (?login_hint=, or the account to sign in
// again) is looked up first, as the Lite login does (#1860): when its domain
// signs in at an outside OpenID provider, the browser goes straight there.
//
// It does not redirect on its own (the card with one button shows instead):
// right after a deliberate sign-out (#905), within 30 s of the last automatic
// attempt from this tab (a failed round trip, #1819), or after an error.
// Switch it off with NEXT_PUBLIC_XS_DIRECT_SIGN_IN=0 at build time.
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Loader2, LogIn, AlertCircle } from "@/components/icons";
import { useConfig } from "@/hooks/use-config";
import { useAuthStore, consumeSignedOut } from "@/stores/auth-store";
import { useAccountStore } from "@/stores/account-store";
import { claimAutoSsoAttempt } from "@/lib/auto-sso-guards";
import { freshLoginRequired } from "@/lib/app-lock/sign-out";
import { discoverOAuth } from "@/lib/oauth/discovery";
import { generateCodeChallenge, generateCodeVerifier, generateState } from "@/lib/oauth/pkce";
import { withProviderDataScopes } from "@/lib/oauth/scopes";
import { getLiteClientId } from "@/lib/auth/lite-tokens";
import { getLiteOAuthRedirectUri, liteDiscoverOAuth, saveLiteOAuthFlow } from "@/lib/auth/lite-oauth";
import { loginHintFrom } from "@/lib/auth/login-hint";
import { toRouterPath, withBasePath } from "@/lib/browser-navigation";
import { endSignInHold } from "@/lib/sign-in-hold";
import { IS_LITE_STALWART } from "@/lib/lite";
import { useThemeStore } from "@/stores/theme-store";
import { goToSavedTarget, readMetaScopes, signInScope } from "@/lib/admin-bridge/sign-in";
import { XsWordmark } from "./xs-wordmark";

export const XS_DIRECT_SIGN_IN = IS_LITE_STALWART && process.env.NEXT_PUBLIC_XS_DIRECT_SIGN_IN !== "0";

const WANTED_SCOPES = ["openid", "email", "profile", "offline_access"];

function pickScope(supported: unknown): string {
  if (!Array.isArray(supported)) return "openid email profile";
  if (!supported.includes("openid")) return "";
  return withProviderDataScopes(WANTED_SCOPES.filter((s) => supported.includes(s)).join(" "), supported);
}

/** The server's own endpoint, at the origin the browser reaches it under (as lib/auth/lite-oauth.ts does). */
function rebase(endpoint: string, serverUrl: string): string {
  const parsed = new URL(endpoint, `${serverUrl}/`);
  return `${new URL(serverUrl).origin}${parsed.pathname}${parsed.search}`;
}

type Phase = "starting" | "idle" | "redirecting" | "failed";

export function XsSignIn() {
  const t = useTranslations("login");
  const router = useRouter();
  const searchParams = useSearchParams();
  const { jmapServerUrl, rememberMeEnabled, isLoading: configLoading } = useConfig();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const accounts = useAccountStore((s) => s.accounts);
  const isAddAccountMode = searchParams.get("mode") === "add-account";
  const reauthId = searchParams.get("account");
  const reauthAccount = accounts.find((a) => a.id === reauthId && a.awaitingSignIn);
  const hint = reauthAccount?.username || searchParams.get("login_hint") || searchParams.get("username") || "";
  const [phase, setPhase] = useState<Phase>("starting");
  const decided = useRef(false);

  const start = useCallback(async () => {
    setPhase("redirecting");
    try {
      const server = (jmapServerUrl || window.location.origin).replace(/\/+$/, "");
      // Who signs the handed-over address in. No answer (no address, an older
      // server, a failed lookup) or the server itself: its own page, as before.
      const account = loginHintFrom(hint);
      const discovery = account ? await liteDiscoverOAuth(server, account) : null;
      const provider = discovery?.external ? discovery : null;
      let authorization: string;
      let token: string;
      let revocation: string | undefined;
      let scope: string;
      if (provider) {
        authorization = provider.metadata.authorization_endpoint;
        token = provider.metadata.token_endpoint;
        revocation = provider.metadata.revocation_endpoint;
        // The admin console uses this session too: the scopes the server requires for it.
        scope = signInScope(provider.scope, provider.requiredScopes, readMetaScopes());
      } else {
        const metadata = await discoverOAuth(server);
        if (!metadata) throw new Error("no OAuth metadata");
        authorization = rebase(metadata.authorization_endpoint, server);
        token = rebase(metadata.token_endpoint, server);
        revocation = metadata.revocation_endpoint ? rebase(metadata.revocation_endpoint, server) : undefined;
        // The admin console uses this session too: add the scopes the server requires for it.
        const required = (metadata as { xploresuite_required_scopes?: unknown }).xploresuite_required_scopes;
        scope = signInScope(pickScope(metadata.scopes_supported), required, readMetaScopes());
      }

      const verifier = generateCodeVerifier();
      const challenge = await generateCodeChallenge(verifier);
      const state = generateState();
      const redirectUri = getLiteOAuthRedirectUri();
      const clientId = getLiteClientId();

      sessionStorage.setItem("oauth_code_verifier", verifier);
      sessionStorage.setItem("oauth_state", state);
      sessionStorage.setItem("oauth_server_url", server);
      sessionStorage.removeItem("oauth_server_id");
      if (isAddAccountMode) sessionStorage.setItem("oauth_add_account_mode", "true");
      else sessionStorage.removeItem("oauth_add_account_mode");
      if (reauthAccount) sessionStorage.setItem("oauth_reauthenticate_account", reauthAccount.id);
      else sessionStorage.removeItem("oauth_reauthenticate_account");
      sessionStorage.setItem(
        "oauth_cookie_slot",
        (reauthAccount?.cookieSlot ?? useAccountStore.getState().getNextCookieSlot()).toString(),
      );
      saveLiteOAuthFlow({ tokenEndpoint: token, clientId, redirectUri, persistent: rememberMeEnabled, revocationEndpoint: revocation });

      const url = new URL(authorization);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      if (scope) url.searchParams.set("scope", scope);
      url.searchParams.set("state", state);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      if (provider) {
        // At the provider, as the Lite login asks it: pick an account to add,
        // or type the password again when a fresh sign-in is required.
        url.searchParams.set("login_hint", account);
        if (isAddAccountMode) url.searchParams.set("prompt", "select_account");
        if (freshLoginRequired()) url.searchParams.set("prompt", "login");
      } else {
        if (hint) url.searchParams.set("login_hint", hint);
        if (isAddAccountMode || freshLoginRequired()) url.searchParams.set("prompt", "login");
      }
      window.location.href = url.toString();
    } catch (err) {
      console.warn("[xploresuite] sign-in could not start:", err);
      setPhase("failed");
    }
  }, [jmapServerUrl, rememberMeEnabled, isAddAccountMode, reauthAccount, hint]);

  useEffect(() => {
    if (configLoading || decided.current) return;
    decided.current = true;
    // Already signed in: on to the app, as the regular login page does.
    if (isAuthenticated && !isAddAccountMode && !reauthAccount) {
      endSignInHold();
      let to = "/";
      try {
        const saved = sessionStorage.getItem("redirect_after_login");
        if (saved) {
          sessionStorage.removeItem("redirect_after_login");
          to = saved;
        }
      } catch { /* ignore */ }
      // The saved address may be the console on another mount (/admin/...).
      goToSavedTarget(to, (path) => router.replace(toRouterPath(path)));
      return;
    }
    endSignInHold();
    const signedOut = consumeSignedOut();
    if (signedOut || searchParams.get("error") || !claimAutoSsoAttempt()) {
      setPhase("idle");
      return;
    }
    void start();
  }, [configLoading, isAuthenticated, isAddAccountMode, reauthAccount, router, searchParams, start]);

  const busy = phase === "starting" || phase === "redirecting";
  return (
    <main className="flex min-h-[calc(100dvh-var(--xs-bar-h,0px))] items-center justify-center bg-secondary px-4 py-10">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 text-card-foreground shadow-sm">
        <div className="flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={withBasePath(resolvedTheme === "dark" ? "/branding/xploresuite/mark-dark.svg" : "/branding/xploresuite/mark.svg")}
            alt=""
            width={56}
            height={56}
            className="mb-5 h-14 w-14"
          />
          <h1 className="text-2xl tracking-tight"><XsWordmark /></h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAddAccountMode ? t("add_account_subtitle") : t("subtitle")}
          </p>
        </div>
        {phase === "failed" && (
          <div role="alert" className="mt-6 flex gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t("error.connection_failed")}</span>
          </div>
        )}
        <Button
          type="button"
          size="lg"
          className="mt-6 w-full gap-2 px-4"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void start()}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogIn className="h-4 w-4" aria-hidden="true" />}
          {busy ? t("signing_in") : t("sign_in")}
        </Button>
      </div>
    </main>
  );
}
