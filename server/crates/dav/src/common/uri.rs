/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

use crate::{DavError, DavResourceName};
use common::{
    DavResourcePath, Server,
    auth::AccessToken,
    storage::dav::{DavFileNameError, canonical_calcard_uri, canonical_dav_resource_uri},
};
use groupware::cache::GroupwareCache;
use http_proto::request::decode_path_element;
use hyper::StatusCode;
use std::{borrow::Cow, fmt::Display};
use trc::AddContext;
use types::collection::Collection;

#[derive(Debug)]
pub(crate) struct UriResource<A, R> {
    pub collection: Collection,
    pub account_id: A,
    pub resource: R,
}

pub(crate) enum Urn {
    Lock(u64),
    Sync(SyncToken),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SyncToken {
    State(u64),
    ChangesPage {
        from: u64,
        snapshot: u64,
        offset: u64,
    },
    InitialPage {
        snapshot: u64,
        after: SyncCursor,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct SyncCursor(u128);

impl SyncCursor {
    const PARENT_BITS: u32 = 33;
    const DOCUMENT_BITS: u32 = 32;

    pub fn new(
        account_id: u32,
        is_container: bool,
        document_id: u32,
        parent_id: Option<u32>,
    ) -> Self {
        let parent = parent_id.map_or(0, |parent_id| u128::from(parent_id) + 1);
        let document = u128::from(document_id) << Self::PARENT_BITS;
        let is_item = u128::from(!is_container) << (Self::PARENT_BITS + Self::DOCUMENT_BITS);
        let account = u128::from(account_id) << (Self::PARENT_BITS + Self::DOCUMENT_BITS + 1);
        SyncCursor(account | is_item | document | parent)
    }

    pub fn from_path(account_id: u32, path: &DavResourcePath<'_>) -> Self {
        SyncCursor::new(
            account_id,
            path.is_container(),
            path.document_id(),
            path.parent_id(),
        )
    }
}

pub(crate) type UnresolvedUri<'x> = UriResource<Option<u32>, Option<&'x str>>;
pub(crate) type OwnedUri<'x> = UriResource<u32, Option<&'x str>>;
pub(crate) type DocumentUri = UriResource<u32, u32>;

pub(crate) trait DavUriResource: Sync + Send {
    fn parse_uri<'x>(
        &self,
        uri: &'x str,
        error_status: StatusCode,
    ) -> impl Future<Output = crate::Result<UnresolvedUri<'x>>> + Send;

    fn validate_uri_with_status<'x>(
        &self,
        access_token: &AccessToken,
        uri: &'x str,
        error_status: StatusCode,
    ) -> impl Future<Output = crate::Result<UnresolvedUri<'x>>> + Send;

    fn validate_uri<'x>(
        &self,
        access_token: &AccessToken,
        uri: &'x str,
    ) -> impl Future<Output = crate::Result<UnresolvedUri<'x>>> + Send;

    fn map_uri_resource(
        &self,
        access_token: &AccessToken,
        uri: OwnedUri<'_>,
    ) -> impl Future<Output = trc::Result<Option<DocumentUri>>> + Send;
}

impl DavUriResource for Server {
    async fn validate_uri<'x>(
        &self,
        access_token: &AccessToken,
        uri: &'x str,
    ) -> crate::Result<UnresolvedUri<'x>> {
        self.validate_uri_with_status(access_token, uri, StatusCode::NOT_FOUND)
            .await
    }

    async fn validate_uri_with_status<'x>(
        &self,
        access_token: &AccessToken,
        uri: &'x str,
        error_status: StatusCode,
    ) -> crate::Result<UnresolvedUri<'x>> {
        let resource = self.parse_uri(uri, error_status).await?;
        if let Some(account_id) = resource.account_id
            && resource.collection != Collection::Principal
            && !access_token.has_access(account_id, resource.collection)
        {
            return Err(DavError::Code(StatusCode::FORBIDDEN));
        }
        Ok(resource)
    }

    async fn parse_uri<'x>(
        &self,
        uri: &'x str,
        error_status: StatusCode,
    ) -> crate::Result<UnresolvedUri<'x>> {
        let (_, uri_parts) = uri
            .split_once("/dav/")
            .ok_or(DavError::Code(error_status))?;

        let mut uri_parts = uri_parts
            .trim_end_matches('/')
            .splitn(3, '/')
            .filter(|x| !x.is_empty());
        let mut resource = UriResource {
            collection: uri_parts
                .next()
                .and_then(DavResourceName::parse)
                .ok_or(DavError::Code(error_status))?
                .into(),
            account_id: None,
            resource: None,
        };
        if let Some(account) = uri_parts.next() {
            // Parse account id
            let account_id = if let Some(account_id) = account.strip_prefix('_') {
                account_id
                    .parse::<u32>()
                    .map_err(|_| DavError::Code(error_status))?
            } else {
                let account = decode_path_element(account);
                self.account_id_from_email(&account, false)
                    .await
                    .caused_by(trc::location!())?
                    .ok_or(DavError::Code(error_status))?
            };

            // Obtain remaining path
            resource.account_id = Some(account_id);
            resource.resource = uri_parts.next();
        }

        Ok(resource)
    }

    async fn map_uri_resource(
        &self,
        access_token: &AccessToken,
        uri: OwnedUri<'_>,
    ) -> trc::Result<Option<DocumentUri>> {
        if let Some(resource) = uri.resource {
            if let Some(resource) = self
                .fetch_groupware_resources(
                    access_token.account_id(),
                    uri.account_id,
                    uri.collection.into(),
                )
                .await
                .caused_by(trc::location!())?
                .by_path(resource)
            {
                Ok(Some(DocumentUri {
                    collection: if resource.is_container() {
                        uri.collection
                    } else {
                        uri.collection.child_collection().unwrap_or(uri.collection)
                    },
                    account_id: uri.account_id,
                    resource: resource.document_id(),
                }))
            } else {
                Ok(None)
            }
        } else {
            Ok(None)
        }
    }
}

impl<'x> UnresolvedUri<'x> {
    pub fn into_owned_uri(self) -> crate::Result<OwnedUri<'x>> {
        Ok(OwnedUri {
            collection: self.collection,
            account_id: self
                .account_id
                .ok_or(DavError::Code(StatusCode::FORBIDDEN))?,
            resource: self.resource,
        })
    }
}

impl OwnedUri<'_> {
    pub fn new_owned(
        collection: Collection,
        account_id: u32,
        resource: Option<&str>,
    ) -> OwnedUri<'_> {
        OwnedUri {
            collection,
            account_id,
            resource,
        }
    }
}

pub(crate) fn canonical_dav_uri(uri: &str) -> Result<Cow<'_, str>, DavFileNameError> {
    match uri
        .split_once("/dav/")
        .and_then(|(_, path)| path.split_once('/'))
        .and_then(|(collection, _)| DavResourceName::parse(collection))
    {
        Some(DavResourceName::File) => canonical_dav_resource_uri(uri),
        Some(DavResourceName::Cal | DavResourceName::Card) => Ok(canonical_calcard_uri(uri)),
        Some(DavResourceName::Principal | DavResourceName::Scheduling) | None => {
            Ok(Cow::Borrowed(uri))
        }
    }
}

/// XploreSuite: the prefix of the WebDAV sync and lock tokens this server issues
/// (`urn:xploresuite:davsync:...`, `urn:xploresuite:davlock:...`).
pub const URN_PREFIX: &str = "urn:xploresuite:";

// alias: remove after XploreSuite 0.2.0
/// The prefix of the tokens issued before the rename. CalDAV/CardDAV clients still hold them, so
/// they are read as the same tokens (same lock, same sync state).
pub const LEGACY_URN_PREFIX: &str = "urn:stalwart:";

impl Urn {
    /// The part of a token after `urn:xploresuite:` or (alias) `urn:stalwart:`.
    fn strip_urn_prefix(token: &str) -> Option<&str> {
        token
            .strip_prefix(URN_PREFIX)
            .or_else(|| token.strip_prefix(LEGACY_URN_PREFIX))
    }

    pub fn try_extract_sync_id(token: &str) -> Option<&str> {
        Self::strip_urn_prefix(token)?
            .strip_prefix("davsync:")
            .map(|x| x.split_once(':').map(|(x, _)| x).unwrap_or(x))
    }

    pub fn parse(input: &str) -> Option<Self> {
        let inbox = Self::strip_urn_prefix(input)?;
        let (kind, id) = inbox.split_once(':')?;
        match kind {
            "davlock" => u64::from_str_radix(id, 16).ok().map(Urn::Lock),
            "davsync" => SyncToken::parse(id).map(Urn::Sync),
            _ => None,
        }
    }

    pub fn try_unwrap_lock(&self) -> Option<u64> {
        match self {
            Urn::Lock(id) => Some(*id),
            _ => None,
        }
    }

    pub fn try_unwrap_sync(&self) -> Option<SyncToken> {
        match self {
            Urn::Sync(token) => Some(*token),
            _ => None,
        }
    }
}

impl Display for Urn {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Urn::Lock(id) => write!(f, "{URN_PREFIX}davlock:{id:x}",),
            Urn::Sync(token) => write!(f, "{URN_PREFIX}davsync:{token}"),
        }
    }
}

impl SyncToken {
    fn parse(input: &str) -> Option<Self> {
        let mut parts = input.splitn(3, ':');
        let id = u64::from_str_radix(parts.next()?, 16).ok()?;
        match (parts.next(), parts.next()) {
            (None, None) => Some(SyncToken::State(id)),
            (Some(after), None) => Some(SyncToken::InitialPage {
                snapshot: id,
                after: SyncCursor(u128::from_str_radix(after.strip_prefix('i')?, 16).ok()?),
            }),
            (Some(offset), Some(snapshot)) => Some(SyncToken::ChangesPage {
                from: id,
                snapshot: u64::from_str_radix(snapshot, 16).ok()?,
                offset: u64::from_str_radix(offset, 16).ok()?,
            }),
            (None, Some(_)) => None,
        }
    }
}

impl Display for SyncToken {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SyncToken::State(id) => write!(f, "{id:x}"),
            SyncToken::ChangesPage {
                from,
                snapshot,
                offset,
            } => write!(f, "{from:x}:{offset:x}:{snapshot:x}"),
            SyncToken::InitialPage { snapshot, after } => {
                write!(f, "{snapshot:x}:i{:x}", after.0)
            }
        }
    }
}

#[cfg(all(test, stalwart_tests))]
#[rustfmt::skip]
#[path = "../../../../../stalwart-tests/unit/dav/src/common/uri/tests.rs"]
mod tests;

#[cfg(test)]
mod xs_urn_alias_tests {
    use super::{SyncToken, Urn};

    #[test]
    fn new_tokens_use_the_new_prefix() {
        assert_eq!(Urn::Lock(0xabc).to_string(), "urn:xploresuite:davlock:abc");
        assert_eq!(
            Urn::Sync(SyncToken::State(0x1f)).to_string(),
            "urn:xploresuite:davsync:1f"
        );
    }

    #[test]
    fn old_lock_token_resolves_to_the_same_lock() {
        let new = Urn::parse("urn:xploresuite:davlock:abc").and_then(|u| u.try_unwrap_lock());
        let old = Urn::parse("urn:stalwart:davlock:abc").and_then(|u| u.try_unwrap_lock());
        assert_eq!(new, Some(0xabc));
        assert_eq!(old, new);
    }

    #[test]
    fn old_sync_token_resolves_to_the_same_state() {
        for token in [
            Urn::Sync(SyncToken::State(0x1f)).to_string(),
            "urn:stalwart:davsync:1f".to_string(),
        ] {
            let parsed = Urn::parse(&token).and_then(|u| u.try_unwrap_sync());
            assert_eq!(parsed, Some(SyncToken::State(0x1f)), "{token}");
            assert_eq!(Urn::try_extract_sync_id(&token), Some("1f"), "{token}");
        }
        // Any page cursor after the id is ignored by the sync-id comparison, in both formats.
        assert_eq!(Urn::try_extract_sync_id("urn:stalwart:davsync:1f:i2"), Some("1f"));
        assert_eq!(Urn::try_extract_sync_id("urn:xploresuite:davsync:1f:i2"), Some("1f"));
    }

    #[test]
    fn other_tokens_are_not_urns() {
        assert!(Urn::parse("urn:other:davlock:abc").is_none());
        assert!(Urn::parse("urn:xploresuite:davother:abc").is_none());
        assert!(Urn::try_extract_sync_id("urn:xploresuite:davlock:abc").is_none());
        assert!(Urn::try_extract_sync_id("urn:stalwart:davlock:abc").is_none());
    }
}
