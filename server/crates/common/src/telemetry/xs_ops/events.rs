/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite: server trace events -> dashboard counters and redacted trace events.

use trc::{
    AuthEvent, DeliveryEvent, Event, EventDetails, EventType, Key, Level, MessageIngestEvent,
    MilterEvent, MtaHookEvent, QueueEvent, SecurityEvent, SieveEvent, SmtpEvent, SpamEvent, Value,
};
use xs_telemetry::{metric_index, trace::FlatEvent};

/// Catalogue index of the counter an event type feeds, before looking at keys.
fn counter_id(typ: EventType) -> Option<&'static str> {
    Some(match typ {
        EventType::Queue(QueueEvent::MessageQueued) => "mail.received",
        EventType::Queue(QueueEvent::AuthenticatedMessageQueued) => "mail.submitted",
        EventType::MessageIngest(MessageIngestEvent::Ham) => "mail.delivered.local",
        EventType::Delivery(DeliveryEvent::Delivered) => "mail.delivered.remote",
        EventType::Queue(QueueEvent::Rescheduled) => "mail.deferred",
        EventType::Delivery(DeliveryEvent::DsnPermFail | DeliveryEvent::Failed) => "mail.bounced",
        EventType::Smtp(
            SmtpEvent::MailFromUnauthenticated
            | SmtpEvent::MailFromUnauthorized
            | SmtpEvent::MailFromNotAllowed
            | SmtpEvent::RelayNotAllowed
            | SmtpEvent::MailboxDoesNotExist
            | SmtpEvent::RcptToGreylisted
            | SmtpEvent::TooManyRecipients
            | SmtpEvent::TooManyInvalidRcpt
            | SmtpEvent::MessageTooLarge
            | SmtpEvent::LoopDetected
            | SmtpEvent::RateLimitExceeded
            | SmtpEvent::ConcurrencyLimitExceeded
            | SmtpEvent::TransferLimitExceeded
            | SmtpEvent::TooManyMessages,
        )
        | EventType::Sieve(SieveEvent::ActionReject)
        | EventType::Milter(MilterEvent::ActionReject)
        | EventType::MtaHook(MtaHookEvent::ActionReject) => "mail.rejected",
        // spam rejects carry Result = "reject" / "discard", see `counter_for`
        EventType::Spam(SpamEvent::Classify) => "spam.rejected",
        // spam is delivered to Junk and also counted as a local delivery
        EventType::MessageIngest(MessageIngestEvent::Spam) => "spam.junk",
        EventType::Auth(AuthEvent::Success) => "auth.success",
        EventType::Auth(AuthEvent::Failed) => "auth.failed",
        EventType::Security(
            SecurityEvent::AuthenticationBan
            | SecurityEvent::AbuseBan
            | SecurityEvent::ScanBan
            | SecurityEvent::LoiterBan,
        ) => "security.banned",
        EventType::Security(SecurityEvent::IpBlocked) => "security.blocked",
        _ => return None,
    })
}

/// Catalogue indexes an event adds one to (usually none or one).
pub fn counters_for(event: &Event<EventDetails>, out: &mut Vec<usize>) {
    out.clear();
    let typ = event.inner.typ;
    let Some(id) = counter_id(typ) else { return };
    if typ == EventType::Spam(SpamEvent::Classify)
        && !matches!(event.value_as_str(Key::Result), Some("reject" | "discard"))
    {
        return;
    }
    if let Some(i) = metric_index(id) {
        out.push(i);
    }
    // a message filed as spam was still stored locally
    if typ == EventType::MessageIngest(MessageIngestEvent::Spam)
        && let Some(i) = metric_index("mail.delivered.local")
    {
        out.push(i);
    }
}

/// Event types the XploreSuite subscriber wants: everything at level info or
/// above by default (what the trace view shows) plus every counted type.
pub fn wanted(typ: EventType) -> bool {
    let level = typ.level();
    (level != Level::Disable && level as u8 >= Level::Info as u8) || counter_id(typ).is_some()
}

fn level_of(level: Level) -> xs_telemetry::trace::Level {
    use xs_telemetry::trace::Level as L;
    match level {
        Level::Trace => L::Trace,
        Level::Debug => L::Debug,
        Level::Info => L::Info,
        Level::Warn => L::Warn,
        Level::Error | Level::Disable => L::Error,
    }
}

fn timestamp(secs: u64) -> String {
    mail_parser::DateTime::from_timestamp(secs as i64).to_rfc3339()
}

/// A value as text; `None` for empty values. Nested errors are flattened with
/// their own keys redacted.
fn value_text(value: &Value, depth: u8) -> Option<String> {
    Some(match value {
        Value::String(s) => s.to_string(),
        Value::UInt(n) => n.to_string(),
        Value::Int(n) => n.to_string(),
        Value::Float(f) => format!("{f}"),
        Value::Timestamp(t) => timestamp(*t),
        Value::Duration(ms) => format!("{ms}ms"),
        Value::Bytes(b) => format!("<{} bytes>", b.len()),
        Value::Bool(b) => b.to_string(),
        Value::Ipv4(ip) => ip.to_string(),
        Value::Ipv6(ip) => ip.to_string(),
        Value::Event(err) if depth < 4 => {
            let mut text = err.as_ref().as_str().to_string();
            let keys: Vec<String> = err
                .keys()
                .iter()
                .filter_map(|(k, v)| {
                    value_text(v, depth + 1)
                        .map(|t| format!("{}={}", k.as_str(), xs_telemetry::redact::value(k.as_str(), &t)))
                })
                .collect();
            if !keys.is_empty() {
                text.push_str(" (");
                text.push_str(&keys.join(", "));
                text.push(')');
            }
            text
        }
        Value::Event(err) => err.as_ref().as_str().to_string(),
        Value::Array(values) => values
            .iter()
            .filter_map(|v| value_text(v, depth + 1))
            .collect::<Vec<_>>()
            .join(", "),
        Value::None => return None,
    })
}

/// The redacted, flattened form of a trace event.
pub fn flatten(event: &Event<EventDetails>, id: u64, node: u64) -> FlatEvent {
    let typ = event.inner.typ;
    let mut flat = FlatEvent::new(
        id,
        event.inner.timestamp,
        node,
        level_of(event.inner.level),
        typ.as_str(),
        typ.description(),
    );
    for (key, value) in &event.keys {
        if *key == Key::SpanId {
            continue;
        }
        if let Some(text) = value_text(value, 0) {
            flat.key(key.as_str(), &text);
        }
    }
    if let Some(span) = &event.inner.span {
        let span_type = span.inner.typ.as_str();
        for (key, value) in &span.keys {
            if *key == Key::SpanId {
                continue;
            }
            if let Some(text) = value_text(value, 0) {
                flat.span_key(span_type, key.as_str(), &text);
            }
        }
    }
    flat
}
