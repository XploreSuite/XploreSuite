/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite: the organisation appearance, the registry singleton `x:XsAppearance` an admin
//! sets in the console (a default theme for everyone who has not picked one, and an optional
//! lock). Everyone, signed in or not, reads it through `GET /api/xploresuite/appearance`
//! (crates/http, `xs_appearance.rs`). Contract: web/lib/xploresuite/org-appearance.ts.

use crate::schema::structs::XsAppearance;

/// The theme ids of `brand/brand.json` `themes[]` (a test keeps them in step).
pub const THEME_IDS: &[&str] = &[
    "calm-indigo",
    "crisp-grid",
    "friendly-rounded",
    "bold-navy",
    "paper-ink",
];

pub fn is_theme_id(value: &str) -> bool {
    THEME_IDS.contains(&value)
}

impl XsAppearance {
    /// The public answer: `{"defaultTheme": string|null, "lockTheme": bool}` and nothing else.
    /// A stored theme this build does not know (a theme removed by an upgrade) reads as no
    /// default, and a lock without a default theme locks nothing, as the web app reads it.
    pub fn public_json(&self) -> String {
        let theme = self.default_theme.as_deref().filter(|id| is_theme_id(id));
        match theme {
            // theme ids are [a-z-] only (is_theme_id), so they need no JSON escaping
            Some(id) => format!(
                "{{\"defaultTheme\":\"{id}\",\"lockTheme\":{}}}",
                self.lock_theme
            ),
            None => "{\"defaultTheme\":null,\"lockTheme\":false}".to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        pickle::{Pickle, PickledStream},
        schema::prelude::{ObjectType, Property},
        types::{EnumImpl, ObjectImpl, error::ValidationError},
    };

    #[test]
    fn theme_ids_match_brand_json() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../brand/brand.json");
        let brand: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(path).expect("brand/brand.json"))
                .expect("brand.json is JSON");
        let ids = brand["themes"]
            .as_array()
            .expect("themes[]")
            .iter()
            .map(|theme| theme["id"].as_str().expect("theme id"))
            .collect::<Vec<_>>();
        assert_eq!(ids, THEME_IDS, "update THEME_IDS from brand/brand.json themes[]");
        assert!(
            THEME_IDS
                .iter()
                .all(|id| id.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')),
            "public_json writes theme ids unescaped"
        );
    }

    #[test]
    fn default_is_no_theme_unlocked() {
        let value = XsAppearance::default();
        assert_eq!(value.default_theme, None);
        assert!(!value.lock_theme);
        assert_eq!(
            value.public_json(),
            r#"{"defaultTheme":null,"lockTheme":false}"#
        );
    }

    #[test]
    fn public_json_has_only_the_two_fields() {
        let value = XsAppearance {
            default_theme: Some("bold-navy".into()),
            lock_theme: true,
        };
        let json: serde_json::Value = serde_json::from_str(&value.public_json()).unwrap();
        let map = json.as_object().unwrap();
        assert_eq!(map.len(), 2);
        assert_eq!(map["defaultTheme"], "bold-navy");
        assert_eq!(map["lockTheme"], true);
    }

    #[test]
    fn unknown_or_missing_theme_reads_as_no_default_and_no_lock() {
        for theme in [None, Some("no-such-theme"), Some(""), Some("Calm-Indigo")] {
            let value = XsAppearance {
                default_theme: theme.map(str::to_string),
                lock_theme: true,
            };
            assert_eq!(
                value.public_json(),
                r#"{"defaultTheme":null,"lockTheme":false}"#,
                "{theme:?}"
            );
        }
    }

    #[test]
    fn validation_refuses_an_unknown_theme() {
        let mut errors = Vec::new();
        let ok = XsAppearance {
            default_theme: Some("paper-ink".into()),
            lock_theme: true,
        };
        assert!(ok.validate(&mut errors) && errors.is_empty());
        assert!(XsAppearance::default().validate(&mut errors) && errors.is_empty());
        let bad = XsAppearance {
            default_theme: Some("neon".into()),
            lock_theme: false,
        };
        assert!(!bad.validate(&mut errors));
        assert!(matches!(
            errors.as_slice(),
            [ValidationError::Invalid { property: Property::DefaultTheme, .. }]
        ));
    }

    #[test]
    fn pickle_round_trip() {
        for value in [
            XsAppearance::default(),
            XsAppearance {
                default_theme: Some("crisp-grid".into()),
                lock_theme: false,
            },
            XsAppearance {
                default_theme: Some("friendly-rounded".into()),
                lock_theme: true,
            },
        ] {
            let out = value.to_pickled_vec();
            let mut stream = PickledStream::new(&out).expect("stream");
            assert_eq!(XsAppearance::unpickle(&mut stream), Some(value));
        }
    }

    #[test]
    fn registered_as_a_singleton_object() {
        assert_eq!(ObjectType::parse("XsAppearance"), Some(ObjectType::XsAppearance));
        assert_eq!(ObjectType::XsAppearance.as_str(), "XsAppearance");
        assert_eq!(
            ObjectType::from_id(ObjectType::XsAppearance.to_id()),
            Some(ObjectType::XsAppearance)
        );
        assert_eq!(XsAppearance::OBJECT, ObjectType::XsAppearance);
        assert_ne!(XsAppearance::FLAGS & crate::schema::prelude::OBJ_SINGLETON, 0);
        for (name, property) in [
            ("defaultTheme", Property::DefaultTheme),
            ("lockTheme", Property::LockTheme),
        ] {
            assert_eq!(Property::parse(name), Some(property));
            assert_eq!(property.as_str(), name);
            assert_eq!(Property::from_id(property.to_id()), Some(property));
        }
        assert_eq!(
            ObjectType::XsAppearance.get_permission(),
            ObjectType::SystemSettings.get_permission()
        );
        assert_eq!(
            ObjectType::XsAppearance.update_permission(),
            ObjectType::SystemSettings.update_permission()
        );
    }
}
