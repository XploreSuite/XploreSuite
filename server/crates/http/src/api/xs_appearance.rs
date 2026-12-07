/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite: `GET /api/xploresuite/appearance`, the organisation appearance an admin sets in
//! the console (registry singleton `x:XsAppearance`, see `registry::xs_appearance`). Public: no
//! sign-in, because every page (the sign-in page too) reads it before anyone is signed in, and it
//! holds no secret. The answer is `{"defaultTheme": string|null, "lockTheme": bool}` and nothing
//! else. Read from the registry on each request, so a change in the console applies at the next
//! page load. Contract: web/lib/xploresuite/org-appearance.ts.

use common::Server;
use http_proto::{HttpRequest, HttpResponse};
use hyper::{Method, StatusCode, header};
use registry::schema::{prelude::ObjectType, structs::XsAppearance};
use trc::AddContext;

pub trait XsAppearanceApi: Sync + Send {
    fn handle_xs_appearance(
        &self,
        req: &HttpRequest,
    ) -> impl Future<Output = trc::Result<HttpResponse>> + Send;
}

impl XsAppearanceApi for Server {
    async fn handle_xs_appearance(&self, req: &HttpRequest) -> trc::Result<HttpResponse> {
        if !allowed_method(req.method()) {
            return Ok(method_not_allowed());
        }
        let appearance = self
            .registry()
            .get(ObjectType::XsAppearance.singleton())
            .await
            .caused_by(trc::location!())?
            .map(XsAppearance::from)
            .unwrap_or_default();
        Ok(appearance_response(&appearance))
    }
}

pub(crate) fn allowed_method(method: &Method) -> bool {
    *method == Method::GET || *method == Method::HEAD
}

pub(crate) fn method_not_allowed() -> HttpResponse {
    HttpResponse::new(StatusCode::METHOD_NOT_ALLOWED).with_header(header::ALLOW, "GET, HEAD")
}

pub(crate) fn appearance_response(appearance: &XsAppearance) -> HttpResponse {
    HttpResponse::new(StatusCode::OK)
        .with_content_type("application/json")
        .with_no_cache()
        .with_text_body(appearance.public_json())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_get_and_head_are_answered() {
        assert!(allowed_method(&Method::GET));
        assert!(allowed_method(&Method::HEAD));
        for method in [Method::POST, Method::PUT, Method::PATCH, Method::DELETE] {
            assert!(!allowed_method(&method), "{method}");
        }
    }
}
