"use client";

import { goToSavedTarget } from "@/lib/admin-bridge/sign-in";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAuthStore } from "@/stores/auth-store";
import { getPathPrefix, toRouterPath } from "@/lib/browser-navigation";
import { LITE_OAUTH_AVAILABLE, getLiteOAuthRedirectUri } from "@/lib/auth/lite-oauth";
import { IS_LITE } from "@/lib/lite";
import { AlertCircle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useParams } from "next/navigation";
import { MailSkeleton } from "@/components/boot-skeleton/mail-skeleton";
import { useSkeletonLabels } from "@/components/boot-skeleton/use-skeleton-labels";

function OAuthCallbackInner() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const t = useTranslations("login");
  const { labels } = useSkeletonLabels();
  const { loginWithOAuth, loginWithServerSso } = useAuthStore();
  const [error, setError] = useState<string | null>(null);
  // The authorization code is single-use: React's development double effect
  // must not spend it twice.
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const errorParam = searchParams.get("error");
    // RFC 9207: the issuer that answered, passed on so the server can refuse a
    // code from another one than the sign-in was sent to.
    const iss = searchParams.get("iss");

    // An authorization answer names each of these once (RFC 6749 section
    // 4.1.2, RFC 9207); an address that repeats one is not taken.
    if (["code", "state", "iss"].some((name) => searchParams.getAll(name).length > 1)) {
      setError("token_exchange_failed");
      return;
    }

    if (errorParam) {
      setError(errorParam === "access_denied" ? "access_denied" : "token_exchange_failed");
      return;
    }

    if (!code) {
      setError("missing_params");
      return;
    }

    const savedState = sessionStorage.getItem("oauth_state");

    // Back from the app lands here again, with the code the sign-in already
    // spent. Lite has no server-side flow to try it with: while that sign-in
    // is on, go on to the app instead of saying the sign-in did not work.
    if (!savedState && IS_LITE && useAuthStore.getState().isAuthenticated) {
      router.replace(toRouterPath(`${getPathPrefix(params.locale as string)}/${params.locale}`));
      return;
    }

    if (savedState) {
      // Classic flow - sessionStorage has the PKCE state (same-tab OAuth)
      if (!state || state !== savedState) {
        setError("invalid_state");
        return;
      }

      const codeVerifier = sessionStorage.getItem("oauth_code_verifier");
      const serverUrl = sessionStorage.getItem("oauth_server_url");
      const serverId = sessionStorage.getItem("oauth_server_id") || undefined;

      if (!codeVerifier || !serverUrl) {
        setError("missing_params");
        return;
      }

      const prefix = getPathPrefix(params.locale as string);
      // Lite on Stalwart registers one locale-free URI (lib/auth/lite-oauth.ts);
      // the entry document brought us here from it.
      const redirectUri = LITE_OAUTH_AVAILABLE
        ? getLiteOAuthRedirectUri()
        : `${window.location.origin}${prefix}/${params.locale}/auth/callback`;

      loginWithOAuth(serverUrl, code, codeVerifier, redirectUri, serverId, iss ?? undefined)
        .then((success) => {
          if (success) {
            sessionStorage.removeItem("oauth_state");
            sessionStorage.removeItem("oauth_code_verifier");
            sessionStorage.removeItem("oauth_server_url");
            sessionStorage.removeItem("oauth_server_id");
            sessionStorage.removeItem("oauth_add_account_mode");
            let redirectTo = `${prefix}/${params.locale}`;
            try {
              const saved = sessionStorage.getItem('redirect_after_login');
              if (saved) {
                sessionStorage.removeItem('redirect_after_login');
                redirectTo = saved;
              }
            } catch { /* sessionStorage may be unavailable */ }
            // The code is spent: the callback address leaves the history, so
            // Back does not come here to try it again.
            // XploreSuite: the saved address may be on another mount of the bundle (/admin/...).
            goToSavedTarget(redirectTo, (path) => router.replace(toRouterPath(path)));
          } else {
            setError("token_exchange_failed");
          }
        })
        .catch(() => {
          setError("token_exchange_failed");
        });
    } else if (state) {
      // Server-side SSO flow - state was stored in encrypted httpOnly cookie.
      const ssoPrefix = getPathPrefix(params.locale as string);
      loginWithServerSso(code, state, iss ?? undefined)
        .then((success) => {
          if (success) {
            let redirectTo = `${ssoPrefix}/${params.locale}`;
            try {
              const saved = sessionStorage.getItem('redirect_after_login');
              if (saved) {
                sessionStorage.removeItem('redirect_after_login');
                redirectTo = saved;
              }
            } catch { /* sessionStorage may be unavailable */ }
            // XploreSuite: the saved address may be on another mount of the bundle (/admin/...).
            goToSavedTarget(redirectTo, (path) => router.replace(toRouterPath(path)));
          } else {
            setError("token_exchange_failed");
          }
        })
        .catch(() => {
          setError("token_exchange_failed");
        });
    } else {
      setError("invalid_state");
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps


  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20">
        <div className="w-full max-w-sm mx-auto px-4 text-center">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-destructive/10 mb-6">
            <AlertCircle className="w-10 h-10 text-destructive" />
          </div>
          <h1 className="text-xl font-medium text-foreground mb-2">
            {t("oauth_error.title")}
          </h1>
          <p className="text-muted-foreground text-sm mb-6">
            {t(`oauth_error.${error}`)}
          </p>
          <Button
            variant="outline"
            onClick={() => router.push(toRouterPath(`${getPathPrefix(params.locale as string)}/${params.locale}/login`))}
          >
            {t("oauth_error.back_to_login")}
          </Button>
        </div>
      </div>
    );
  }

  // A finished sign-in lands in the mailbox (or the page saved before it),
  // so the mail page's skeleton: it stays in place while the app loads there.
  return <MailSkeleton label={t("oauth_completing")} labels={labels} />;
}

export default function OAuthCallbackPage() {
  const t = useTranslations("login");
  const { labels } = useSkeletonLabels();
  return (
    <Suspense fallback={<MailSkeleton label={t("oauth_completing")} labels={labels} />}>
      <OAuthCallbackInner />
    </Suspense>
  );
}
