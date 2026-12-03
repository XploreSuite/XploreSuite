/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! Secret redaction for trace events shown to administrators.
//!
//! Two layers: whole values of keys that carry raw protocol data or key
//! material are replaced, and in every other string anything that looks like a
//! credential (an Authorization header, SASL PLAIN/LOGIN data, password=,
//! token=, ...) is cut out. Redaction is deliberately over-eager: a false
//! positive hides a harmless word, a false negative leaks a password.

pub const REDACTED: &str = "[redacted]";

/// Keys whose value is always replaced: raw protocol lines (may contain
/// AUTH/LOGIN data), key material, message headers, Sieve scripts, opaque values.
const WHOLE_VALUE_KEYS: &[&str] = &["contents", "key", "headers", "script", "value", "query"];

/// Keys holding a URL: scheme and host are kept, path and query are not
/// (Web Push endpoints and webhook URLs carry capability tokens in the path).
const URL_KEYS: &[&str] = &["url"];

/// Keys holding an HTTP path: the path is kept, the query string is not.
const PATH_KEYS: &[&str] = &["path"];

/// Keys holding protocol commands: everything after a LOGIN/AUTH verb goes.
const COMMAND_KEYS: &[&str] = &["command"];

/// `(pattern, kind)`; patterns are lower-case ASCII matched case-insensitively.
/// `Token`: redact the token that follows (after `=`, `:`, spaces, quotes).
/// `Rest`: redact everything after the pattern.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Cut {
    Token,
    Rest,
}

const SECRET_PATTERNS: &[(&str, Cut)] = &[
    ("authorization", Cut::Rest),
    ("bearer ", Cut::Token),
    ("basic ", Cut::Token),
    ("auth plain", Cut::Rest),
    ("auth login", Cut::Rest),
    ("auth xoauth2", Cut::Rest),
    ("auth oauthbearer", Cut::Rest),
    ("authenticate plain", Cut::Rest),
    ("password", Cut::Token),
    ("passwd", Cut::Token),
    ("secret", Cut::Token),
    ("access_token", Cut::Token),
    ("refresh_token", Cut::Token),
    ("id_token", Cut::Token),
    ("client_secret", Cut::Token),
    ("token=", Cut::Token),
    ("code=", Cut::Token),
    ("code_verifier", Cut::Token),
    ("verificationcode", Cut::Token),
    ("apikey", Cut::Token),
    ("api_key", Cut::Token),
    ("-----begin", Cut::Rest),
];

const COMMAND_PATTERNS: &[&str] = &["login ", "auth ", "authenticate ", "pass "];

fn is_token_end(c: char) -> bool {
    c.is_whitespace() || matches!(c, '&' | ',' | ';' | '"' | '\'' | ')' | '}' | ']' | '>')
}

fn is_token_lead(c: char) -> bool {
    c.is_whitespace() || matches!(c, '=' | ':' | '"' | '\'')
}

/// Finds `needle` (lower-case ASCII) in `hay` case-insensitively from byte `start`.
fn find_ci(hay: &str, needle: &str, start: usize) -> Option<usize> {
    let h = hay.as_bytes();
    let n = needle.as_bytes();
    if n.is_empty() || h.len() < n.len() {
        return None;
    }
    (start..=h.len() - n.len()).find(|&i| {
        hay.is_char_boundary(i) && h[i..i + n.len()].iter().zip(n).all(|(a, b)| a.to_ascii_lowercase() == *b)
    })
}

/// Cuts credentials out of free text.
pub fn scrub(text: &str) -> String {
    let mut out = text.to_string();
    for (pattern, cut) in SECRET_PATTERNS {
        let mut from = 0;
        while let Some(at) = find_ci(&out, pattern, from) {
            let after = at + pattern.len();
            let rest = &out[after..];
            let lead: usize = rest
                .char_indices()
                .find(|(_, c)| !is_token_lead(*c))
                .map_or(rest.len(), |(i, _)| i);
            match cut {
                Cut::Rest => {
                    if after + lead < out.len() {
                        out.replace_range(after + lead.., REDACTED);
                    }
                    break;
                }
                Cut::Token => {
                    // `password` alone in a sentence ("wrong password") has no
                    // value: only cut when a separator introduced one
                    let token_start = after + lead;
                    let token_len = out[token_start..]
                        .char_indices()
                        .find(|(_, c)| is_token_end(*c))
                        .map_or(out.len() - token_start, |(i, _)| i);
                    let has_separator = lead > 0 || pattern.ends_with(['=', ' ']);
                    if has_separator && token_len > 0 && out[token_start..].starts_with(REDACTED) {
                        from = token_start + REDACTED.len();
                    } else if has_separator && token_len > 0 {
                        out.replace_range(token_start..token_start + token_len, REDACTED);
                        from = token_start + REDACTED.len();
                    } else {
                        from = after;
                    }
                }
            }
            if from >= out.len() {
                break;
            }
        }
    }
    out
}

/// Keeps `scheme://host[:port]`, drops path, query and fragment.
fn url_origin(url: &str) -> String {
    let Some(scheme_end) = url.find("://") else {
        return REDACTED.to_string();
    };
    let rest = &url[scheme_end + 3..];
    let host_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    // credentials in the authority
    let authority = &rest[..host_end];
    let host = authority.rsplit_once('@').map_or(authority, |(_, h)| h);
    let origin = format!("{}://{}", &url[..scheme_end], host);
    if host_end < rest.len() {
        format!("{origin}/{REDACTED}")
    } else {
        origin
    }
}

fn strip_query(path: &str) -> String {
    match path.find(['?', '#']) {
        Some(i) => format!("{}?{REDACTED}", &path[..i]),
        None => path.to_string(),
    }
}

/// Redacts one key's string value (key names as in trace events, camelCase).
pub fn value(key: &str, raw: &str) -> String {
    let key_lc = key.to_ascii_lowercase();
    if WHOLE_VALUE_KEYS.contains(&key_lc.as_str()) {
        if raw.is_empty() {
            String::new()
        } else {
            REDACTED.to_string()
        }
    } else if URL_KEYS.contains(&key_lc.as_str()) {
        url_origin(raw)
    } else if PATH_KEYS.contains(&key_lc.as_str()) {
        scrub(&strip_query(raw))
    } else if COMMAND_KEYS.contains(&key_lc.as_str()) {
        let mut s = scrub(raw);
        if !s.contains(REDACTED) {
            for p in COMMAND_PATTERNS {
                if let Some(at) = find_ci(&s, p, 0) {
                    s.replace_range(at + p.len().., REDACTED);
                    break;
                }
            }
        }
        s
    } else {
        scrub(raw)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whole_value_keys() {
        assert_eq!(value("contents", "a1 LOGIN alice hunter2"), REDACTED);
        assert_eq!(value("Contents", "x"), REDACTED);
        assert_eq!(value("headers", "Authorization: x"), REDACTED);
        assert_eq!(value("key", "-----BEGIN"), REDACTED);
        assert_eq!(value("contents", ""), "");
    }

    #[test]
    fn urls_and_paths() {
        assert_eq!(
            value("url", "https://push.example.net/wpush/v2/gAAAAABsecret?x=1"),
            "https://push.example.net/[redacted]"
        );
        assert_eq!(value("url", "https://user:pw@h.example:8443"), "https://h.example:8443");
        assert_eq!(value("url", "not a url"), REDACTED);
        assert_eq!(
            value("path", "/api/live/delivery?token=abc.def"),
            "/api/live/delivery?[redacted]"
        );
        assert_eq!(value("path", "/jmap/session"), "/jmap/session");
    }

    #[test]
    fn credentials_in_text() {
        assert_eq!(
            scrub("Authorization: Bearer eyJhbGciOi.x.y"),
            "Authorization: [redacted]"
        );
        assert_eq!(scrub("used bearer abc123 here"), "used bearer [redacted] here");
        assert_eq!(scrub("BASIC YWxpY2U6c2VjcmV0"), "BASIC [redacted]");
        assert_eq!(scrub("AUTH PLAIN AGFsaWNlAHNlY3JldA=="), "AUTH PLAIN [redacted]");
        assert_eq!(scrub("password=hunter2&user=bob"), "password=[redacted]&user=bob");
        assert_eq!(scrub(r#"{"password":"hunter2"}"#), r#"{"password":"[redacted]"}"#);
        assert_eq!(scrub("/auth?code=xyz&state=1"), "/auth?code=[redacted]&state=1");
        assert_eq!(
            scrub("refresh_token=r1 access_token=a1"),
            "refresh_token=[redacted] access_token=[redacted]"
        );
        assert_eq!(scrub("-----BEGIN PRIVATE KEY-----\nMII"), "-----BEGIN [redacted]");
    }

    #[test]
    fn harmless_text_kept() {
        assert_eq!(scrub("Authentication failed"), "Authentication failed");
        assert_eq!(scrub("wrong password"), "wrong password");
        assert_eq!(scrub("Password"), "Password");
        assert_eq!(scrub("alice@example.org"), "alice@example.org");
        assert_eq!(scrub(""), "");
        assert_eq!(value("accountName", "alice"), "alice");
        assert_eq!(value("remoteIp", "127.0.0.1"), "127.0.0.1");
        assert_eq!(scrub("Ünïcode passwörd ok"), "Ünïcode passwörd ok");
    }

    #[test]
    fn repeated_and_idempotent() {
        let once = scrub("token=a token=b password: c");
        assert_eq!(once, "token=[redacted] token=[redacted] password: [redacted]");
        assert_eq!(scrub(&once), once);
    }

    #[test]
    fn commands() {
        assert_eq!(value("command", "LOGIN alice secret"), "LOGIN [redacted]");
        assert_eq!(value("command", "AUTH PLAIN abc"), "AUTH PLAIN [redacted]");
        assert_eq!(value("command", "EHLO mx.example"), "EHLO mx.example");
        assert_eq!(value("command", "PASS hunter2"), "PASS [redacted]");
    }
}
