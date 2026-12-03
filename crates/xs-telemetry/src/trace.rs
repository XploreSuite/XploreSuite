/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! Trace events as shown in the admin UI: flattened, redacted, filterable.

use crate::{json, redact};

/// Same order and numbering as the server's trace levels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Level {
    Trace = 0,
    Debug = 1,
    Info = 2,
    Warn = 3,
    Error = 4,
}

impl Level {
    pub fn parse(s: &str) -> Option<Level> {
        match s.to_ascii_lowercase().as_str() {
            "trace" => Some(Level::Trace),
            "debug" => Some(Level::Debug),
            "info" => Some(Level::Info),
            "warn" | "warning" => Some(Level::Warn),
            "error" => Some(Level::Error),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Level::Trace => "trace",
            Level::Debug => "debug",
            Level::Info => "info",
            Level::Warn => "warn",
            Level::Error => "error",
        }
    }
}

/// One event, already redacted (build it with [`FlatEvent::new`] + [`FlatEvent::key`]).
#[derive(Debug, Clone, PartialEq)]
pub struct FlatEvent {
    pub id: u64,
    pub ts: u64,
    pub node: u64,
    pub level: Level,
    /// e.g. `auth.failed`
    pub typ: String,
    /// Human description of the event type.
    pub text: String,
    pub keys: Vec<(String, String)>,
    /// Type and keys of the connection (span) the event belongs to, if any.
    pub span: Option<(String, Vec<(String, String)>)>,
}

impl FlatEvent {
    pub fn new(id: u64, ts: u64, node: u64, level: Level, typ: &str, text: &str) -> Self {
        FlatEvent {
            id,
            ts,
            node,
            level,
            typ: typ.to_string(),
            text: text.to_string(),
            keys: Vec::new(),
            span: None,
        }
    }

    /// Adds a key, redacting its value.
    pub fn key(&mut self, key: &str, raw: &str) {
        push_key(&mut self.keys, key, raw);
    }

    pub fn span_key(&mut self, span_type: &str, key: &str, raw: &str) {
        let span = self.span.get_or_insert_with(|| (span_type.to_string(), Vec::new()));
        push_key(&mut span.1, key, raw);
    }

    /// All keys of the event and its span.
    fn all_keys(&self) -> impl Iterator<Item = &(String, String)> {
        self.keys
            .iter()
            .chain(self.span.iter().flat_map(|(_, keys)| keys.iter()))
    }

    pub fn to_json(&self) -> String {
        let mut out = String::with_capacity(256);
        out.push_str(&format!(
            "{{\"id\":{},\"ts\":{},\"node\":{},\"level\":\"{}\",\"type\":",
            self.id,
            self.ts,
            self.node,
            self.level.as_str()
        ));
        json::write_str(&mut out, &self.typ);
        out.push_str(",\"text\":");
        json::write_str(&mut out, &self.text);
        out.push_str(",\"keys\":");
        json::write_object(&mut out, &self.keys);
        if let Some((typ, keys)) = &self.span {
            out.push_str(",\"span\":{\"type\":");
            json::write_str(&mut out, typ);
            out.push_str(",\"keys\":");
            json::write_object(&mut out, keys);
            out.push('}');
        }
        out.push('}');
        out
    }
}

/// Keys are unique per event; a repeated key (e.g. several `causedBy`) is
/// joined with "; " so nothing is lost and the JSON object stays valid.
fn push_key(keys: &mut Vec<(String, String)>, key: &str, raw: &str) {
    let value = redact::value(key, raw);
    if let Some((_, v)) = keys.iter_mut().find(|(k, _)| k == key) {
        v.push_str("; ");
        v.push_str(&value);
    } else {
        keys.push((key.to_string(), value));
    }
}

/// Limits for one filter, so a request cannot make matching expensive.
const MAX_TYPES: usize = 64;
const MAX_TEXT: usize = 256;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Filter {
    /// Exact types and prefixes (`smtp.`); empty = all.
    pub types: Vec<TypeMatch>,
    pub min_level: Option<Level>,
    /// Lower-case account name or id.
    pub account: Option<String>,
    pub ip: Option<String>,
    /// Lower-case text.
    pub text: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum TypeMatch {
    Exact(String),
    Prefix(String),
}

fn decode_component(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
                match hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                    Some(b) => {
                        out.push(b);
                        i += 2;
                    }
                    None => out.push(b'%'),
                }
            }
            b => out.push(b),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

impl Filter {
    /// Parses the query string of a tracing request (`type`, `level`,
    /// `account`, `ip`, `q`; other parameters are ignored).
    pub fn parse(query: &str) -> Result<Filter, String> {
        let mut filter = Filter::default();
        for pair in query.split('&').filter(|p| !p.is_empty()) {
            let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
            let v = decode_component(v);
            let v = v.trim();
            if v.is_empty() {
                continue;
            }
            if v.len() > MAX_TEXT {
                return Err(format!("parameter '{k}' is too long"));
            }
            match k {
                "type" => {
                    for t in v.split(',').map(str::trim).filter(|t| !t.is_empty()) {
                        if filter.types.len() >= MAX_TYPES {
                            return Err("too many event types".into());
                        }
                        let t = t.to_ascii_lowercase();
                        if !t.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '*' | '_')) {
                            return Err(format!("invalid event type '{t}'"));
                        }
                        filter.types.push(match t.strip_suffix('*') {
                            Some(prefix) => TypeMatch::Prefix(prefix.to_string()),
                            None => TypeMatch::Exact(t),
                        });
                    }
                }
                "level" => {
                    filter.min_level =
                        Some(Level::parse(v).ok_or_else(|| format!("invalid level '{v}'"))?);
                }
                "account" => filter.account = Some(v.to_lowercase()),
                "ip" => filter.ip = Some(v.to_ascii_lowercase()),
                "q" => filter.text = Some(v.to_lowercase()),
                _ => {}
            }
        }
        Ok(filter)
    }

    pub fn is_empty(&self) -> bool {
        *self == Filter::default()
    }

    pub fn matches(&self, event: &FlatEvent) -> bool {
        if let Some(min) = self.min_level
            && event.level < min
        {
            return false;
        }
        if !self.types.is_empty()
            && !self.types.iter().any(|t| match t {
                TypeMatch::Exact(e) => event.typ == *e,
                TypeMatch::Prefix(p) => event.typ.starts_with(p.as_str()),
            })
        {
            return false;
        }
        if let Some(account) = &self.account
            && !event.all_keys().any(|(k, v)| {
                matches!(k.as_str(), "accountName" | "accountId") && v.to_lowercase() == *account
            })
        {
            return false;
        }
        if let Some(ip) = &self.ip
            && !event.all_keys().any(|(k, v)| {
                matches!(k.as_str(), "remoteIp" | "ip") && v.to_ascii_lowercase().starts_with(ip.as_str())
            })
        {
            return false;
        }
        if let Some(text) = &self.text {
            let hit = event.typ.contains(text.as_str())
                || event.text.to_lowercase().contains(text.as_str())
                || event
                    .all_keys()
                    .any(|(_, v)| v.to_lowercase().contains(text.as_str()))
                || event
                    .span
                    .as_ref()
                    .is_some_and(|(t, _)| t.contains(text.as_str()));
            if !hit {
                return false;
            }
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ev(typ: &str, level: Level, keys: &[(&str, &str)]) -> FlatEvent {
        let mut e = FlatEvent::new(1, 1_764_753_600, 1, level, typ, "Some text");
        for (k, v) in keys {
            e.key(k, v);
        }
        e
    }

    #[test]
    fn parse_filters() {
        let f = Filter::parse("type=smtp.*,auth.failed&level=warn&account=Alice&ip=127.0.&q=Hello%20World&x=1").unwrap();
        assert_eq!(
            f.types,
            vec![TypeMatch::Prefix("smtp.".into()), TypeMatch::Exact("auth.failed".into())]
        );
        assert_eq!(f.min_level, Some(Level::Warn));
        assert_eq!(f.account.as_deref(), Some("alice"));
        assert_eq!(f.ip.as_deref(), Some("127.0."));
        assert_eq!(f.text.as_deref(), Some("hello world"));
        assert!(Filter::parse("").unwrap().is_empty());
        assert!(Filter::parse("type=&q=").unwrap().is_empty());
        assert!(Filter::parse("level=loud").is_err());
        assert!(Filter::parse("type=a<b").is_err());
        assert!(Filter::parse(&format!("q={}", "a".repeat(300))).is_err());
        assert_eq!(Filter::parse("q=a+b%2").unwrap().text.as_deref(), Some("a b%2"));
    }

    #[test]
    fn match_type_level() {
        let e = ev("smtp.connection-start", Level::Info, &[]);
        assert!(Filter::parse("type=smtp.*").unwrap().matches(&e));
        assert!(Filter::parse("type=smtp.connection-start").unwrap().matches(&e));
        assert!(!Filter::parse("type=smtp.connection").unwrap().matches(&e));
        assert!(!Filter::parse("type=imap.*").unwrap().matches(&e));
        assert!(Filter::parse("level=info").unwrap().matches(&e));
        assert!(!Filter::parse("level=warn").unwrap().matches(&e));
        assert!(Filter::parse("type=*").unwrap().matches(&e));
    }

    #[test]
    fn match_account_ip_text_including_span() {
        let mut e = ev("auth.failed", Level::Info, &[("accountName", "Alice@Example.org")]);
        e.span_key("imap.connection-start", "remoteIp", "192.168.1.20");
        assert!(Filter::parse("account=alice@example.org").unwrap().matches(&e));
        assert!(!Filter::parse("account=bob").unwrap().matches(&e));
        assert!(Filter::parse("ip=192.168.").unwrap().matches(&e));
        assert!(Filter::parse("ip=192.168.1.20").unwrap().matches(&e));
        assert!(!Filter::parse("ip=10.").unwrap().matches(&e));
        assert!(Filter::parse("q=imap.conn").unwrap().matches(&e));
        assert!(Filter::parse("q=SOME").unwrap().matches(&e));
        assert!(!Filter::parse("q=zzz").unwrap().matches(&e));
        assert!(Filter::parse("account=alice@example.org&ip=192.").unwrap().matches(&e));
        assert!(!Filter::parse("account=alice@example.org&ip=10.").unwrap().matches(&e));
    }

    #[test]
    fn keys_are_redacted_and_json_valid() {
        let mut e = ev(
            "imap.raw-input",
            Level::Info,
            &[("contents", "a1 LOGIN alice hunter2"), ("details", "token=abc"), ("causedBy", "x")],
        );
        e.key("causedBy", "y");
        e.span_key("imap.connection-start", "url", "https://push.example/secret-path");
        let j = e.to_json();
        assert!(!j.contains("hunter2"), "{j}");
        assert!(!j.contains("abc"), "{j}");
        assert!(!j.contains("secret-path"), "{j}");
        assert!(j.contains(r#""causedBy":"x; y""#), "{j}");
        assert!(j.starts_with(r#"{"id":1,"ts":1764753600,"node":1,"level":"info","type":"imap.raw-input""#), "{j}");
        assert!(j.contains(r#""span":{"type":"imap.connection-start","keys":{"url":"https://push.example/[redacted]"}}"#), "{j}");
        // the redacted value cannot be found with a text filter either
        assert!(!Filter::parse("q=hunter2").unwrap().matches(&e));
    }
}
