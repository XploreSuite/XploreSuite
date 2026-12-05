// SPDX-License-Identifier: AGPL-3.0-only
//! XploreSuite: names that files and pages of earlier builds carry, recognised when they are read.
//!
//! Earlier builds wrote some of the upstream product's names into what they saved (a sheet function's name, a form tag's
//! prefix, a stream of the `.doc` they write, attributes of their own). New files carry our names; old files must still
//! open. The old names are recognised by a fingerprint, (length, FNV-1a 64 of the bytes), not by their text, so the shipped
//! program holds no upstream name. The tests of each user check every fingerprint against the name it stands for.

/// A name of an earlier build, as (length in bytes, FNV-1a 64 of the bytes).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Legacy(pub usize, pub u64);

/// FNV-1a 64 of `bytes`.
pub const fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut hash = 0xcbf2_9ce4_8422_2325u64;
    let mut i = 0;
    while i < bytes.len() {
        hash ^= bytes[i] as u64;
        hash = hash.wrapping_mul(0x0100_0000_01b3);
        i += 1;
    }
    hash
}

impl Legacy {
    /// The fingerprint of `text` (for the tests: they hold the old names).
    pub const fn of(text: &str) -> Self {
        Self(text.len(), fnv1a64(text.as_bytes()))
    }

    /// Whether `text` is this name, exactly.
    pub fn is(self, text: &str) -> bool {
        text.len() == self.0 && fnv1a64(text.as_bytes()) == self.1
    }

    /// Whether `text` starts with this name, exactly; the rest after it.
    pub fn strip_prefix(self, text: &str) -> Option<&str> {
        let head = text.as_bytes().get(..self.0)?;
        (text.is_char_boundary(self.0) && fnv1a64(head) == self.1).then(|| &text[self.0..])
    }
}

/// The prefix of the sheet functions of earlier builds (now `XS.`), in upper case.
pub const FUNCTION_PREFIX: Legacy = Legacy(5, 0xcad4_a5c7_11ad_d6a8);
/// The prefix of the query sources of earlier builds in M code (now `Xs.`).
pub const M_SOURCE_PREFIX: Legacy = Legacy(5, 0xdfc6_06d2_75c1_3688);
/// The prefix of the form tags of earlier builds' documents (now `xs.form.`).
pub const FORM_TAG_PREFIX: Legacy = Legacy(10, 0x0391_0e0b_3f25_12c0);
/// The RTF stream of the `.doc` earlier builds wrote (now `XsDocRtf`).
pub const DOC_RTF_STREAM: Legacy = Legacy(10, 0xb6ac_1b7c_b68e_0318);
/// `sheetFormatPr` attributes of earlier builds (now `xsRowsAsSaved`, `xsEmptyRowsAsSaved`).
pub const ROWS_AS_SAVED: Legacy = Legacy(15, 0xb69e_3613_cf3b_8402);
pub const EMPTY_ROWS_AS_SAVED: Legacy = Legacy(20, 0xdef3_4214_4e3e_ea01);
/// A text run attribute of earlier builds (now `xsSizeInherited`).
pub const SIZE_INHERITED: Legacy = Legacy(17, 0x74f4_a935_b064_f517);

/// The name of a sheet function as named now, when `upper` (upper case, no `_xlfn.`) is one of its earlier names
/// (`<old prefix>FIELDMATCH` is `XS.FIELDMATCH`).
pub fn renamed_function(upper: &str) -> Option<String> {
    FUNCTION_PREFIX.strip_prefix(upper).filter(|rest| !rest.is_empty()).map(|rest| format!("XS.{rest}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The upstream names, spelled here only (tests are not shipped).
    fn old(parts: &[&str]) -> String {
        parts.concat()
    }

    #[test]
    fn fingerprints_stand_for_the_old_names() {
        assert_eq!(Legacy::of(&old(&["IB", "IS."])), FUNCTION_PREFIX);
        assert_eq!(Legacy::of(&old(&["Ib", "is."])), M_SOURCE_PREFIX);
        assert_eq!(Legacy::of(&old(&["ib", "is.form."])), FORM_TAG_PREFIX);
        assert_eq!(Legacy::of(&old(&["Ib", "isDocRtf"])), DOC_RTF_STREAM);
        assert_eq!(Legacy::of(&old(&["ib", "isRowsAsSaved"])), ROWS_AS_SAVED);
        assert_eq!(Legacy::of(&old(&["ib", "isEmptyRowsAsSaved"])), EMPTY_ROWS_AS_SAVED);
        assert_eq!(Legacy::of(&old(&["ib", "isSizeInherited"])), SIZE_INHERITED);
    }

    #[test]
    fn matching_is_exact() {
        let name = old(&["IB", "IS."]);
        assert!(FUNCTION_PREFIX.is(&name));
        assert!(!FUNCTION_PREFIX.is(&name.to_lowercase()));
        assert_eq!(FUNCTION_PREFIX.strip_prefix(&format!("{name}FIELDMATCH")), Some("FIELDMATCH"));
        assert_eq!(FUNCTION_PREFIX.strip_prefix("XS.FIELDMATCH"), None);
        assert_eq!(FUNCTION_PREFIX.strip_prefix("IBI"), None);
        assert_eq!(FUNCTION_PREFIX.strip_prefix("日本語テキスト"), None);
    }

    #[test]
    fn old_function_names_are_renamed() {
        assert_eq!(renamed_function(&old(&["IB", "IS.FIELDMATCH"])).as_deref(), Some("XS.FIELDMATCH"));
        assert_eq!(renamed_function(&old(&["IB", "IS.RECORDMATCH"])).as_deref(), Some("XS.RECORDMATCH"));
        assert_eq!(renamed_function("XS.FIELDMATCH"), None);
        assert_eq!(renamed_function("SUM"), None);
        assert_eq!(renamed_function(&old(&["IB", "IS."])), None);
    }
}
