/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

use super::{
    CLIENT_ID_MAX_LEN,
    cimd::{CimdClient, CimdError},
    client_id::{CLIENT_ID_HEADER, ClientMeta, decode_client_id},
    registration::{
        is_safe_redirect_target, post_logout_redirect_uri_matches, redirect_uri_matches,
    },
    scope::OAuthScopes,
};
use crate::{
    Server,
    config::resource::ResourceIdentifiers,
    manager::{app_client::is_safe_authority, application::AppClientDocument},
};
use registry::schema::{
    enums::{OAuthClientKind, OAuthGrantType},
    prelude::{ObjectType, Property, UTCDateTime},
    structs::OAuthClient,
};
use std::net::IpAddr;
use trc::AddContext;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ResolveMode {
    Authorize,
    Token,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RequestOrigin<'x> {
    pub is_tls: bool,
    pub authority: &'x str,
}

#[derive(Debug, Clone, Copy)]
pub struct ResolveContext<'x> {
    pub mode: ResolveMode,
    pub origin: Option<RequestOrigin<'x>>,
    pub remote_ip: IpAddr,
}

#[derive(Debug, Clone, Copy)]
pub enum AppOriginPolicy<'x> {
    TrustedHosts(&'x ResourceIdentifiers),
    SameOrigin(RequestOrigin<'x>),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApplicationClient {
    pub client_name: Option<String>,
    pub logo_uri: Option<String>,
    pub redirect_uris: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ResolvedClient {
    Stateless(ClientMeta),
    Registered(Box<OAuthClient>),
    RegisteredApplication(Box<OAuthClient>),
    Application(ApplicationClient),
    Cimd(Option<Box<CimdClient>>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClientRejection {
    TooLong,
    Unknown,
    Expired,
    Metadata(CimdError),
}

const LOGO_DATA_URI_PREFIX: &str = "data:image/";

impl Server {
    pub async fn resolve_oauth_client(
        &self,
        client_id: &str,
        ctx: &ResolveContext<'_>,
    ) -> trc::Result<Result<ResolvedClient, ClientRejection>> {
        if client_id.len() > CLIENT_ID_MAX_LEN {
            return Ok(Err(ClientRejection::TooLong));
        } else if client_id.starts_with(CLIENT_ID_HEADER) {
            return Ok(
                decode_client_id(self.core.oauth.oauth_key.as_bytes(), client_id)
                    .map(ResolvedClient::Stateless)
                    .ok_or(ClientRejection::Unknown),
            );
        }

        let is_https = client_id.starts_with("https://");
        if is_https || client_id.starts_with("http://") {
            if let Some(app) = self.app_origin_policy(ctx.origin).and_then(|policy| {
                self.inner
                    .data
                    .applications
                    .recognize_client(client_id, policy)
            }) {
                return Ok(Ok(ResolvedClient::Application(app)));
            }

            match self.registered_oauth_client(client_id).await? {
                Err(ClientRejection::Unknown) if is_https => {}
                result => return Ok(result.map(|client| self.registered_client(client))),
            }

            let url = match self.check_cimd_policy(client_id) {
                Ok(url) => url,
                Err(err) => return Ok(Err(ClientRejection::Metadata(err))),
            };

            match ctx.mode {
                ResolveMode::Authorize => Ok(self
                    .cimd_client(client_id, url)
                    .await?
                    .map(|client| ResolvedClient::Cimd(Some(Box::new(client))))
                    .map_err(ClientRejection::Metadata)),
                ResolveMode::Token => Ok(Ok(ResolvedClient::Cimd(None))),
            }
        } else {
            Ok(self
                .registered_oauth_client(client_id)
                .await?
                .map(|client| self.registered_client(client)))
        }
    }

    fn registered_client(&self, client: Box<OAuthClient>) -> ResolvedClient {
        if self
            .inner
            .data
            .applications
            .is_application_client_id(&client.client_id)
        {
            ResolvedClient::RegisteredApplication(client)
        } else {
            ResolvedClient::Registered(client)
        }
    }

    pub async fn is_post_logout_redirect_uri_allowed(
        &self,
        client_id: &str,
        uri: &str,
        origin: RequestOrigin<'_>,
    ) -> trc::Result<bool> {
        if client_id.len() > CLIENT_ID_MAX_LEN
            || client_id.starts_with(CLIENT_ID_HEADER)
            || !is_safe_redirect_target(uri)
        {
            return Ok(false);
        }

        let is_https = client_id.starts_with("https://");
        if !is_https && !client_id.starts_with("http://") {
            return Ok(self
                .registered_oauth_client(client_id)
                .await?
                .is_ok_and(|client| {
                    post_logout_redirect_uri_matches(client.post_logout_redirect_uris.iter(), uri)
                }));
        }

        if let Some(matches) = self.app_origin_policy(Some(origin)).and_then(|policy| {
            self.inner
                .data
                .applications
                .post_logout_redirect_uri_matches(client_id, policy, uri)
        }) {
            return Ok(matches);
        }

        match self.registered_oauth_client(client_id).await? {
            Err(ClientRejection::Unknown) if is_https => {}
            result => {
                return Ok(result.is_ok_and(|client| {
                    post_logout_redirect_uri_matches(client.post_logout_redirect_uris.iter(), uri)
                }));
            }
        }

        let Ok(url) = self.check_cimd_policy(client_id) else {
            return Ok(false);
        };
        Ok(self.cimd_client(client_id, url).await?.is_ok_and(|client| {
            post_logout_redirect_uri_matches(&client.post_logout_redirect_uris, uri)
        }))
    }

    pub fn app_origin_policy<'x>(
        &'x self,
        origin: Option<RequestOrigin<'x>>,
    ) -> Option<AppOriginPolicy<'x>> {
        if self.registry().is_bootstrap_mode() || self.registry().is_recovery_mode() {
            origin.map(AppOriginPolicy::SameOrigin)
        } else {
            Some(AppOriginPolicy::TrustedHosts(&self.core.network.resources))
        }
    }

    pub fn application_client_document(
        &self,
        prefix: &str,
        origin: RequestOrigin<'_>,
    ) -> AppClientDocument {
        let applications = &self.inner.data.applications;
        if self.registry().is_bootstrap_mode() || self.registry().is_recovery_mode() {
            applications.client_document(
                prefix,
                origin.is_tls,
                origin.authority,
                AppOriginPolicy::SameOrigin(origin),
            )
        } else {
            applications.client_document(
                prefix,
                origin.is_tls || !cfg!(feature = "dev_mode"),
                origin.authority,
                AppOriginPolicy::TrustedHosts(&self.core.network.resources),
            )
        }
    }

    pub async fn external_issuer_for_host(&self, authority: &str) -> trc::Result<Option<String>> {
        if self.registry().is_bootstrap_mode() || self.registry().is_recovery_mode() {
            return Ok(None);
        }
        let host = match authority.strip_prefix('[') {
            Some(_) => return Ok(None),
            None => authority
                .rsplit_once(':')
                .map_or(authority, |(host, _)| host),
        };
        Ok(self
            .get_directory_for_host(host)
            .await
            .caused_by(trc::location!())?
            .and_then(|directory| directory.oidc_discovery_document())
            .map(|discovery| discovery.document.issuer.clone()))
    }

    async fn registered_oauth_client(
        &self,
        client_id: &str,
    ) -> trc::Result<Result<Box<OAuthClient>, ClientRejection>> {
        let mut id = self.registered_oauth_client_key(client_id).await?;
        // XploreSuite: the web app's client was registered as `bulwark-webmail` before it became
        // `xploresuite-web`. Either name finds the other's registration, so installs provisioned
        // before the rename accept the new web bundle, and logins (refresh tokens) issued to the
        // old name keep working after a re-provisioning.
        if id.is_none()
            && let Some(alias) = web_client_alias(client_id)
        {
            id = self.registered_oauth_client_key(alias).await?;
        }
        let Some(id) = id else {
            return Ok(Err(ClientRejection::Unknown));
        };
        let Some(client) = self
            .registry()
            .object::<OAuthClient>(id.id())
            .await
            .caused_by(trc::location!())?
        else {
            return Ok(Err(ClientRejection::Unknown));
        };

        if client
            .expires_at
            .is_some_and(|expires_at| expires_at.timestamp() <= UTCDateTime::now().timestamp())
        {
            Ok(Err(ClientRejection::Expired))
        } else {
            Ok(Ok(Box::new(client)))
        }
    }

    async fn registered_oauth_client_key(
        &self,
        client_id: &str,
    ) -> trc::Result<Option<registry::types::id::ObjectId>> {
        self.registry()
            .primary_key(
                ObjectType::OAuthClient.into(),
                Property::ClientId,
                client_id.as_bytes().to_vec(),
            )
            .await
            .caused_by(trc::location!())
    }
}

/// The web app's OAuth client id, and the id it had before the rename.
pub const WEB_CLIENT_ID: &str = "xploresuite-web";
// alias: remove after XploreSuite 0.2.0 (with web_client_alias and is_same_client)
pub const LEGACY_WEB_CLIENT_ID: &str = "bulwark-webmail";

/// The other name of the web app's client, for either of its two names.
pub fn web_client_alias(client_id: &str) -> Option<&'static str> {
    match client_id {
        WEB_CLIENT_ID => Some(LEGACY_WEB_CLIENT_ID),
        LEGACY_WEB_CLIENT_ID => Some(WEB_CLIENT_ID),
        _ => None,
    }
}

/// Whether two client ids name the same client: equal, or the web app's two names. Codes,
/// grants and refresh tokens issued to `bulwark-webmail` stay valid for `xploresuite-web` (and
/// the reverse), so sessions survive the switch of the Application's oauthClientId.
pub fn is_same_client(a: &str, b: &str) -> bool {
    a == b || web_client_alias(a) == Some(b)
}

impl AppOriginPolicy<'_> {
    #[cfg(feature = "dev_mode")]
    pub fn accepts(&self, _is_tls: bool, authority: &str) -> bool {
        is_safe_authority(authority)
    }

    #[cfg(not(feature = "dev_mode"))]
    pub fn accepts(&self, is_tls: bool, authority: &str) -> bool {
        match self {
            AppOriginPolicy::TrustedHosts(resources) => {
                is_tls && resources.is_trusted_host(authority)
            }
            AppOriginPolicy::SameOrigin(origin) => {
                origin.is_tls == is_tls
                    && is_safe_authority(authority)
                    && origin.authority.eq_ignore_ascii_case(authority)
            }
        }
    }
}

impl RequestOrigin<'_> {
    pub fn scheme(&self) -> &'static str {
        if self.is_tls { "https" } else { "http" }
    }
}

impl ResolvedClient {
    pub fn kind(&self) -> OAuthClientKind {
        match self {
            ResolvedClient::Stateless(_) => OAuthClientKind::Dynamic,
            ResolvedClient::Registered(_) => OAuthClientKind::Registered,
            ResolvedClient::RegisteredApplication(_) | ResolvedClient::Application(_) => {
                OAuthClientKind::FirstParty
            }
            ResolvedClient::Cimd(_) => OAuthClientKind::MetadataDocument,
        }
    }

    pub fn granted_scopes(&self, requested: OAuthScopes) -> OAuthScopes {
        match self {
            ResolvedClient::RegisteredApplication(_) | ResolvedClient::Application(_) => {
                requested | OAuthScopes::FULL
            }
            _ => requested,
        }
    }

    pub fn requires_consent(&self) -> bool {
        !matches!(self, ResolvedClient::Application(_))
    }

    pub fn is_verified(&self) -> bool {
        match self {
            ResolvedClient::Registered(_) => true,
            ResolvedClient::RegisteredApplication(_) | ResolvedClient::Application(_) => true,
            ResolvedClient::Stateless(_) | ResolvedClient::Cimd(_) => false,
        }
    }


    pub fn display_name(&self) -> Option<&str> {
        match self {
            ResolvedClient::Stateless(meta) => meta.client_name.as_deref(),
            ResolvedClient::Registered(client) | ResolvedClient::RegisteredApplication(client) => {
                client.description.as_deref()
            }
            ResolvedClient::Application(app) => app.client_name.as_deref(),
            ResolvedClient::Cimd(client) => client.as_ref()?.client_name.as_deref(),
        }
    }

    pub fn display_logo(&self) -> Option<&str> {
        match self {
            ResolvedClient::Registered(client) | ResolvedClient::RegisteredApplication(client) => {
                client
                    .logo
                    .as_deref()
                    .filter(|logo| logo.starts_with(LOGO_DATA_URI_PREFIX))
            }
            ResolvedClient::Application(app) => app.logo_uri.as_deref(),
            ResolvedClient::Stateless(_) | ResolvedClient::Cimd(_) => None,
        }
    }

    pub fn client_host(&self) -> Option<&str> {
        match self {
            ResolvedClient::Cimd(Some(client)) => Some(client.client_host.as_str()),
            _ => None,
        }
    }

    pub fn redirect_uris(&self) -> &[String] {
        match self {
            ResolvedClient::Stateless(meta) => &meta.redirect_uris,
            ResolvedClient::Registered(client) | ResolvedClient::RegisteredApplication(client) => {
                client.redirect_uris.as_slice()
            }
            ResolvedClient::Application(app) => &app.redirect_uris,
            ResolvedClient::Cimd(Some(client)) => &client.redirect_uris,
            ResolvedClient::Cimd(None) => &[],
        }
    }

    pub fn redirect_uri_matches(&self, redirect_uri: &str) -> bool {
        is_safe_redirect_target(redirect_uri)
            && self
                .redirect_uris()
                .iter()
                .any(|registered| redirect_uri_matches(registered, redirect_uri))
    }

    pub fn allowed_scopes(&self) -> Option<OAuthScopes> {
        let scopes = match self {
            ResolvedClient::RegisteredApplication(_) | ResolvedClient::Application(_) => {
                return None;
            }
            ResolvedClient::Stateless(meta) => meta.scopes,
            ResolvedClient::Registered(client) => {
                let scopes = OAuthScopes::from_registry(client.scopes.iter());
                if self.is_verified() {
                    scopes
                } else {
                    scopes.without(OAuthScopes::FULL)
                }
            }
            ResolvedClient::Cimd(Some(client)) => client.scopes.without(OAuthScopes::FULL),
            ResolvedClient::Cimd(None) => OAuthScopes::NONE,
        };
        Some(scopes | OAuthScopes::ALWAYS_ALLOWED)
    }

    pub fn secret_hash(&self) -> Option<&str> {
        match self {
            ResolvedClient::Registered(client) | ResolvedClient::RegisteredApplication(client) => {
                client.secret.as_deref().filter(|secret| !secret.is_empty())
            }
            _ => None,
        }
    }

    pub fn is_confidential(&self) -> bool {
        self.secret_hash().is_some()
    }

    pub fn allows_grant(&self, grant: OAuthGrantType) -> bool {
        match self {
            ResolvedClient::Registered(client) | ResolvedClient::RegisteredApplication(client) => {
                client.grant_types.contains(&grant)
            }
            ResolvedClient::Stateless(_) => true,
            ResolvedClient::Application(_) | ResolvedClient::Cimd(_) => {
                grant != OAuthGrantType::DeviceCode
            }
        }
    }
}

impl ClientRejection {
    pub fn as_str(&self) -> &'static str {
        match self {
            ClientRejection::TooLong => "Client id is too long",
            ClientRejection::Unknown => "Unknown client id",
            ClientRejection::Expired => "Client registration has expired",
            ClientRejection::Metadata(err) => err.as_str(),
        }
    }
}

#[cfg(all(test, stalwart_tests))]
#[rustfmt::skip]
#[path = "../../../../../../stalwart-tests/unit/common/src/auth/oauth/client/tests.rs"]
mod tests;

#[cfg(test)]
mod web_client_alias_tests {
    use super::{LEGACY_WEB_CLIENT_ID, WEB_CLIENT_ID, is_same_client, web_client_alias};

    #[test]
    fn the_two_web_client_names_find_each_other_and_nothing_else() {
        assert_eq!(web_client_alias(WEB_CLIENT_ID), Some(LEGACY_WEB_CLIENT_ID));
        assert_eq!(web_client_alias(LEGACY_WEB_CLIENT_ID), Some(WEB_CLIENT_ID));
        assert_eq!(web_client_alias("xploresuite-web "), None);
        assert_eq!(web_client_alias("XPLORESUITE-WEB"), None);
        assert_eq!(web_client_alias("bulwark-mobile"), None);
        assert_eq!(web_client_alias(""), None);
    }

    #[test]
    fn same_client_both_ways() {
        assert_eq!(WEB_CLIENT_ID, "xploresuite-web");
        assert!(is_same_client(WEB_CLIENT_ID, LEGACY_WEB_CLIENT_ID));
        assert!(is_same_client(LEGACY_WEB_CLIENT_ID, WEB_CLIENT_ID));
        assert!(is_same_client(WEB_CLIENT_ID, WEB_CLIENT_ID));
        assert!(is_same_client("other", "other"));
        assert!(!is_same_client(WEB_CLIENT_ID, "other"));
        assert!(!is_same_client("bulwark-mobile", WEB_CLIENT_ID));
        assert!(!is_same_client("bulwark-mobile", LEGACY_WEB_CLIENT_ID));
    }
}

#[cfg(test)]
mod xs_app_redirect_tests {
    use super::{ApplicationClient, ResolvedClient};
    use crate::manager::app_client::AppClientTemplate;

    // Upstream's separate mobile and desktop apps signed in on these. XploreSuite has no such
    // apps (phones and desktops use the installable web app), so nothing may register them.
    const REMOVED_APP_REDIRECTS: [&str; 4] = [
        "bulwarkmobile://auth/callback",
        "org.bulwarkmail.mobile:/auth/callback",
        "http://127.0.0.1/bulwark-desktop/callback",
        "http://127.0.0.1:51234/bulwark-desktop/callback",
    ];

    fn template(redirect_uris: &[&str]) -> Result<AppClientTemplate, &'static str> {
        let doc = serde_json::json!({ "client_name": "Web", "redirect_uris": redirect_uris });
        AppClientTemplate::parse(doc.to_string().as_bytes(), 64, |_| true)
    }

    #[test]
    fn a_bundle_cannot_register_the_removed_app_redirects() {
        for uri in REMOVED_APP_REDIRECTS {
            assert!(template(&[uri]).is_err(), "{uri} was accepted");
            assert!(template(&["oauth/callback", uri]).is_err(), "{uri} was accepted");
        }
    }

    #[test]
    fn the_web_client_accepts_only_its_own_callback() {
        let client = ResolvedClient::Application(
            template(&["oauth/callback"])
                .unwrap()
                .client("https://mail.example.org/webmail/"),
        );
        assert!(client.redirect_uri_matches("https://mail.example.org/webmail/oauth/callback"));
        for uri in REMOVED_APP_REDIRECTS {
            assert!(!client.redirect_uri_matches(uri), "{uri} matched");
        }

        // Nor does a client registered with only a web callback take them.
        let registered = ResolvedClient::Application(ApplicationClient {
            client_name: None,
            logo_uri: None,
            redirect_uris: vec!["https://mail.example.org/webmail/oauth/callback".into()],
        });
        for uri in REMOVED_APP_REDIRECTS {
            assert!(!registered.redirect_uri_matches(uri), "{uri} matched");
        }
    }
}
