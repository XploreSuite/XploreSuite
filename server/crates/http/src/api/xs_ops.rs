/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite: `/api/xs/...` routes of the admin dashboard and live tracing.
//! See `docs/dashboard.md` for the API; the data comes from
//! `common::telemetry::xs_ops`.

use crate::auth::authenticate::{Authenticator, HttpAuthenticated};
use common::{
    Server,
    telemetry::xs_ops::{self, EVENT_BUFFER, MAX_LIVE_SESSIONS, MAX_SESSION_SECS, NodeSel, OpsState},
};
use http_body_util::{StreamBody, combinators::BoxBody};
use http_proto::{HttpRequest, HttpResponse, HttpSessionData, JsonResponse, ToHttpResponse};
use hyper::{
    Method, StatusCode,
    body::{Bytes, Frame},
};
use registry::schema::enums::Permission;
use serde_json::json;
use std::{sync::Arc, time::Duration};
use tokio::sync::broadcast::error::RecvError;
use utils::url_params::UrlParams;
use xs_telemetry::{series::Range, trace::Filter};

const KEEPALIVE_SECS: u64 = 15;
const DEFAULT_RECENT: usize = 200;

pub trait XsOpsApi: Sync + Send {
    fn handle_xs_request(
        &self,
        req: &HttpRequest,
        session: &HttpSessionData,
        path: &[&str],
    ) -> impl Future<Output = trc::Result<HttpResponse>> + Send;
}

fn bad_parameter(details: impl Into<String>) -> trc::Error {
    trc::ResourceEvent::BadParameters
        .into_err()
        .details(details.into())
}

fn sse_frame(event: &str, data: &str) -> Frame<Bytes> {
    Frame::data(Bytes::from(format!("event: {event}\ndata: {data}\n\n")))
}

fn running() -> trc::Result<&'static Arc<OpsState>> {
    xs_ops::state().ok_or_else(|| {
        trc::ResourceEvent::NotFound
            .into_err()
            .details("The dashboard is not running on this node (recovery mode?)")
    })
}

/// 409 when a tracing request names another node: events are per node.
fn other_node(state: &OpsState, params: &UrlParams<'_>) -> Option<HttpResponse> {
    match NodeSel::parse(params.get("node")) {
        Some(NodeSel::Id(id)) if id != state.node_id => Some(
            JsonResponse::with_status(
                StatusCode::CONFLICT,
                json!({
                    "type": "about:blank",
                    "status": 409,
                    "title": "Wrong node",
                    "detail": "Trace events are kept per node; connect to the requested node.",
                    "servingNode": state.node_id,
                }),
            )
            .no_cache()
            .into_http_response(),
        ),
        _ => None,
    }
}

impl XsOpsApi for Server {
    async fn handle_xs_request(
        &self,
        req: &HttpRequest,
        session: &HttpSessionData,
        path: &[&str],
    ) -> trc::Result<HttpResponse> {
        // path = ["xs", <group>, <name>]
        let route = (
            path.get(1).copied().unwrap_or_default(),
            path.get(2).copied().unwrap_or_default(),
        );
        if !matches!(
            route,
            ("ops", "info")
                | ("metrics", "series" | "latest")
                | ("tracing", "recent" | "live")
        ) {
            return Err(trc::ResourceEvent::NotFound.into_err());
        }
        if req.method() != Method::GET {
            return Ok(HttpResponse::new(StatusCode::METHOD_NOT_ALLOWED)
                .with_header(hyper::header::ALLOW, "GET"));
        }

        let access_token = {
            let HttpAuthenticated { access_token, .. } =
                self.authenticate_headers(req, session).await?;
            access_token
        };
        access_token.enforce_permission(if route.0 == "tracing" {
            Permission::SysTracerGet
        } else {
            Permission::SysMetricsGet
        })?;

        let state = running()?;
        let query = req.uri().query().unwrap_or_default();
        let params = UrlParams::new(req.uri().query());

        match route {
            ("ops", "info") => Ok(JsonResponse::new(state.info(self).await)
                .no_cache()
                .into_http_response()),
            ("metrics", "latest") => Ok(JsonResponse::new(state.latest())
                .no_cache()
                .into_http_response()),
            ("metrics", _) => {
                let range = Range::parse(params.get("range").unwrap_or("1h"))
                    .ok_or_else(|| bad_parameter("range must be 1h, 24h or 7d"))?;
                let node = NodeSel::parse(params.get("node"))
                    .ok_or_else(|| bad_parameter("node must be self, all or a node id"))?;
                Ok(JsonResponse::new(state.series(self, range, node).await?)
                    .no_cache()
                    .into_http_response())
            }
            ("tracing", "recent") => {
                if let Some(response) = other_node(state, &params) {
                    return Ok(response);
                }
                let filter = Filter::parse(query).map_err(bad_parameter)?;
                let limit = params
                    .parse::<usize>("limit")
                    .unwrap_or(DEFAULT_RECENT)
                    .clamp(1, EVENT_BUFFER);
                let events = state.recent(&filter, limit);
                let mut body = format!(
                    "{{\"node\":{},\"dropped\":{},\"events\":[",
                    state.node_id,
                    state.events_overwritten()
                );
                for (i, event) in events.iter().enumerate() {
                    if i > 0 {
                        body.push(',');
                    }
                    body.push_str(&event.to_json());
                }
                body.push_str("]}");
                Ok(HttpResponse::new(StatusCode::OK)
                    .with_content_type("application/json")
                    .with_no_cache()
                    .with_text_body(body))
            }
            _ => {
                if let Some(response) = other_node(state, &params) {
                    return Ok(response);
                }
                let filter = Filter::parse(query).map_err(bad_parameter)?;
                let backfill = params.parse::<usize>("backfill").unwrap_or(0).min(EVENT_BUFFER);
                // subscribe first, then take the backfill: nothing falls in between
                // 429 + Retry-After when the node's live sessions are taken (a limit error would
                // go through the JMAP request-error mapping, which answers limits with 400)
                let Some(mut live) = state.start_live() else {
                    return Ok(JsonResponse::with_status(
                        StatusCode::TOO_MANY_REQUESTS,
                        json!({
                            "type": "about:blank",
                            "status": 429,
                            "title": "Too many live tracing sessions",
                            "detail": format!(
                                "At most {MAX_LIVE_SESSIONS} live tracing sessions per node; \
                                 close one or try again shortly."
                            ),
                        }),
                    )
                    .no_cache()
                    .into_http_response()
                    .with_header("retry-after", "10"));
                };
                let initial = state.recent(&filter, backfill);
                let node = state.node_id;

                Ok(HttpResponse::new(StatusCode::OK)
                    .with_content_type("text/event-stream")
                    .with_cache_control("no-store")
                    .with_header("x-accel-buffering", "no")
                    .with_stream_body(BoxBody::new(StreamBody::new(async_stream::stream! {
                        yield Ok(Frame::data(Bytes::from(format!(
                            "retry: 5000\nevent: hello\ndata: {{\"node\":{node},\"maxSeconds\":{MAX_SESSION_SECS}}}\n\n"
                        ))));
                        let mut last_id = 0;
                        for event in initial {
                            last_id = event.id;
                            yield Ok(sse_frame("trace", &event.to_json()));
                        }
                        let deadline = tokio::time::sleep(Duration::from_secs(MAX_SESSION_SECS));
                        tokio::pin!(deadline);
                        let mut keepalive = tokio::time::interval(Duration::from_secs(KEEPALIVE_SECS));
                        keepalive.tick().await;
                        loop {
                            tokio::select! {
                                received = live.rx.recv() => match received {
                                    Ok(event) => {
                                        if event.id > last_id && filter.matches(&event) {
                                            yield Ok(sse_frame("trace", &event.to_json()));
                                        }
                                    }
                                    Err(RecvError::Lagged(dropped)) => {
                                        yield Ok(sse_frame("lagged", &format!("{{\"dropped\":{dropped}}}")));
                                    }
                                    Err(RecvError::Closed) => break,
                                },
                                _ = keepalive.tick() => {
                                    yield Ok(Frame::data(Bytes::from_static(b": keepalive\n\n")));
                                }
                                _ = &mut deadline => {
                                    yield Ok(sse_frame("end", "{\"reason\":\"max-duration\"}"));
                                    break;
                                }
                            }
                        }
                    }))))
            }
        }
    }
}
