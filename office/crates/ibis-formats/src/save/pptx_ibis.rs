// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) ibis inc.
// Additional terms under AGPL-3.0 section 7(b): see NOTICE.
//! ibisOffice's own features PowerPoint does not have (text wrap round pictures and videos, linked text boxes), kept in
//! extensions (`ext`) of the part's `extLst` that PowerPoint ignores (an `ext` with an unknown `uri` is skipped; it is
//! saved back as it is).
//!
//! * `presentation.xml`: `<ibis:features/>` says the features are on for the file (the user answered the question once).
//! * a shape's `cNvPr/a:extLst`: `<ibis:shape/>` (its wrap round it, whether its text ignores the wrap, its place in a chain).
use ibis_doc_model::{IbisShapeExt, ObjectWrap, ObjectWrapKind};
use ibis_ooxml::{NodeId, XmlDocument};

use super::pptx_new::Prefixes;
use crate::Error;

/// The namespace of the editor's own elements, as written.
/// XploreSuite: files saved before the rename carry the upstream namespace; they are still read (`is_ibis_ns`).
pub(crate) const NS_IBIS: &str = "urn:xploresuite:office:2026";
/// The namespace of the saved queries of the query editor (a workbook's Custom XML Data part), as written; the upstream one
/// is still read (`is_queries_ns`).
pub(crate) const QUERIES_NS: &str = "urn:xploresuite:office:queries";

/// XploreSuite: the namespaces files saved before the rename carry, as (length, FNV-1a 64 of the bytes). They are recognised
/// by this fingerprint, not by the text, so the shipped program holds no upstream name; the tests below check each against
/// the namespace it stands for.
const LEGACY_NS_IBIS: (usize, u64) = (36, 0xc3d5_ece9_d1e8_753f);
const LEGACY_QUERIES_NS: (usize, u64) = (37, 0x77eb_8fe8_f507_3dd5);

const fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut hash = 0xcbf2_9ce4_8422_2325u64;
    let mut i = 0;
    while i < bytes.len() {
        hash ^= bytes[i] as u64;
        hash = hash.wrapping_mul(0x0100_0000_01b3);
        i += 1;
    }
    hash
}

fn is_legacy(ns: &str, (len, hash): (usize, u64)) -> bool {
    ns.len() == len && fnv1a64(ns.as_bytes()) == hash
}

/// Whether `ns` is the namespace of the editor's own elements: the one written now, or the one of files saved before.
pub(crate) fn is_ibis_ns(ns: Option<&str>) -> bool {
    ns.is_some_and(|ns| ns == NS_IBIS || is_legacy(ns, LEGACY_NS_IBIS))
}

/// Whether `ns` is the namespace of the saved queries: the one written now, or the one of files saved before.
pub(crate) fn is_queries_ns(ns: Option<&str>) -> bool {
    ns.is_some_and(|ns| ns == QUERIES_NS || is_legacy(ns, LEGACY_QUERIES_NS))
}

/// Whether `xml` (a whole part) is the saved queries: its root element is `queries` in either namespace.
pub(crate) fn is_queries_part(xml: &str) -> bool {
    roxmltree::Document::parse(xml).is_ok_and(|doc| doc.root_element().tag_name().name() == "queries" && is_queries_ns(doc.root_element().tag_name().namespace()))
}
/// The `uri` of ibisOffice's extension in `presentation.xml`.
pub(crate) const URI_FEATURES: &str = "{1B15C0DE-0001-4B15-9E77-1B15A0F0C001}";
/// The `uri` of ibisOffice's extension in a shape's `cNvPr`.
pub(crate) const URI_SHAPE: &str = "{1B15C0DE-0002-4B15-9E77-1B15A0F0C002}";

/// The `ext` of `holder`'s `extLst` with `uri`.
pub(crate) fn find_ext(doc: &XmlDocument, holder: NodeId, uri: &str) -> Option<(NodeId, NodeId)> {
    let list = doc.elements(holder).find(|&n| doc.local_name(n) == "extLst")?;
    let ext = doc.elements(list).find(|&e| doc.local_name(e) == "ext" && doc.attr(e, "uri") == Some(uri))?;
    Some((list, ext))
}

/// `holder`'s extension `uri` made to hold `inner` (an element in ibisOffice's namespace, written with its own `xmlns:ibis`);
/// `None` removes it (and the `extLst` when it is then empty). `holder` is the part's root or a `cNvPr`; a new `extLst` goes
/// where the schema puts it: last.
pub(crate) fn set_ext(doc: &mut XmlDocument, holder: NodeId, uri: &str, inner: Option<&str>) -> Result<(), Error> {
    if let Some((list, ext)) = find_ext(doc, holder, uri) {
        doc.detach(ext);
        if doc.elements(list).next().is_none() {
            doc.detach(list);
        }
    }
    let Some(inner) = inner else { return Ok(()) };
    let existing = doc.elements(holder).find(|&n| doc.local_name(n) == "extLst");
    let list = match existing {
        Some(l) => l,
        None => {
            let x = Prefixes::at(doc, holder);
            // (The `a:` extLst of a `cNvPr`; the `p:` one of a part's root: the prefix of the holder's own namespace.)
            let prefix = if doc.local_name(holder) == "cNvPr" { x.a.clone() } else { x.p.clone() };
            let node = x.import(doc, &format!("<{prefix}extLst/>"))?;
            let at = doc.children(holder).len();
            doc.insert(holder, at, node);
            node
        }
    };
    let x = Prefixes::at(doc, list);
    let prefix = if doc.local_name(holder) == "cNvPr" { x.a.clone() } else { x.p.clone() };
    let ext = x.import(doc, &format!("<{prefix}ext uri=\"{uri}\">{inner}</{prefix}ext>"))?;
    let at = doc.children(list).len();
    doc.insert(list, at, ext);
    Ok(())
}

/// The file's ibisOffice features made on (`true`) or off.
pub(crate) fn write_features(doc: &mut XmlDocument, root: NodeId, enabled: bool) -> Result<(), Error> {
    let inner = format!("<ibis:features xmlns:ibis=\"{NS_IBIS}\" version=\"1\"/>");
    set_ext(doc, root, URI_FEATURES, enabled.then_some(inner.as_str()))
}

/// A shape's extension read from the attributes of its `ibis:shape` (`attr` gives one by name).
pub(crate) fn shape_ext_from<'a>(attr: impl Fn(&str) -> Option<&'a str>) -> IbisShapeExt {
    let kind = match attr("wrap") {
        Some("square") => ObjectWrapKind::Square,
        Some("topBottom") => ObjectWrapKind::TopBottom,
        _ => ObjectWrapKind::None,
    };
    let num = |name: &str| attr(name).and_then(|v| v.parse::<u32>().ok());
    let flag = |name: &str| matches!(attr(name), Some("1" | "true"));
    IbisShapeExt {
        wrap: ObjectWrap {
            kind,
            // (`margin` alone: one space for the four sides.)
            margins: ["marginL", "marginT", "marginR", "marginB"].map(|name| attr(name).or_else(|| attr("margin")).and_then(|v| v.parse().ok()).unwrap_or(ObjectWrap::DEFAULT_MARGIN)),
        },
        ignore_wrap: flag("ignoreWrap"),
        chain: num("chain").zip(num("order")).map(|(chain, order)| ibis_doc_model::ibis_text::ChainLink { chain, order, joined: flag("joined"), padding: flag("padding") }),
    }
}

/// The `ibis:shape` element for `ext`.
fn shape_xml(ext: &IbisShapeExt) -> String {
    let mut s = format!("<ibis:shape xmlns:ibis=\"{NS_IBIS}\"");
    match ext.wrap.kind {
        ObjectWrapKind::None => {}
        ObjectWrapKind::Square | ObjectWrapKind::TopBottom => {
            let [l, t, r, b] = ext.wrap.margins;
            let name = if ext.wrap.kind == ObjectWrapKind::Square { "square" } else { "topBottom" };
            s.push_str(&format!(" wrap=\"{name}\" marginL=\"{l}\" marginT=\"{t}\" marginR=\"{r}\" marginB=\"{b}\""));
        }
    }
    if ext.ignore_wrap {
        s.push_str(" ignoreWrap=\"1\"");
    }
    if let Some(link) = ext.chain {
        s.push_str(&format!(" chain=\"{}\" order=\"{}\"", link.chain, link.order));
        if link.joined {
            s.push_str(" joined=\"1\"");
        }
        if link.padding {
            s.push_str(" padding=\"1\"");
        }
    }
    s.push_str("/>");
    s
}

/// A shape's (its `cNvPr`'s) extension made `ext` (`None`: taken away).
pub(crate) fn write_shape_ext(doc: &mut XmlDocument, c_nv_pr: NodeId, ext: Option<&IbisShapeExt>) -> Result<(), Error> {
    let inner = ext.map(shape_xml);
    set_ext(doc, c_nv_pr, URI_SHAPE, inner.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;

    // The namespaces of files saved before XploreSuite's rename (tests only: never in the shipped program).
    const OLD_NS_IBIS: &str = concat!("https://ibis", "office.jp/ns/office/2026");
    const OLD_QUERIES_NS: &str = concat!("https://ibis.ne.jp/ibis", "office/queries");

    #[test]
    fn xploresuite_legacy_fingerprints_stand_for_the_old_namespaces() {
        assert_eq!((OLD_NS_IBIS.len(), fnv1a64(OLD_NS_IBIS.as_bytes())), LEGACY_NS_IBIS);
        assert_eq!((OLD_QUERIES_NS.len(), fnv1a64(OLD_QUERIES_NS.as_bytes())), LEGACY_QUERIES_NS);
        // FNV-1a 64 of the empty input and of "a" (the published test vectors).
        assert_eq!(fnv1a64(b""), 0xcbf2_9ce4_8422_2325);
        assert_eq!(fnv1a64(b"a"), 0xaf63_dc4c_8601_ec8c);
    }

    #[test]
    fn xploresuite_namespaces_new_and_old_are_read_others_are_not() {
        assert!(is_ibis_ns(Some(NS_IBIS)));
        assert!(is_ibis_ns(Some(OLD_NS_IBIS)));
        assert!(is_queries_ns(Some(QUERIES_NS)));
        assert!(is_queries_ns(Some(OLD_QUERIES_NS)));
        assert!(!is_ibis_ns(None));
        assert!(!is_ibis_ns(Some("")));
        assert!(!is_ibis_ns(Some(QUERIES_NS)), "each check knows only its own namespace");
        assert!(!is_queries_ns(Some(OLD_NS_IBIS)));
        assert!(!is_ibis_ns(Some("http://schemas.openxmlformats.org/presentationml/2006/main")));
        // Same length as the old namespace, one letter different.
        let near = OLD_NS_IBIS.replace("2026", "2027");
        assert_eq!(near.len(), OLD_NS_IBIS.len());
        assert!(!is_ibis_ns(Some(&near)));
        assert!(!is_ibis_ns(Some(&OLD_NS_IBIS.to_uppercase())), "namespace names are compared exactly");
        // The namespaces written now name no upstream product.
        for ns in [NS_IBIS, QUERIES_NS] {
            assert!(!ns.to_ascii_lowercase().contains("ibis"), "{ns}");
        }
    }

    #[test]
    fn xploresuite_queries_part_is_recognised_in_either_namespace() {
        let part = |ns: &str| format!("<?xml version=\"1.0\"?>\n<queries xmlns=\"{ns}\" version=\"1\">query\tA</queries>");
        assert!(is_queries_part(&part(QUERIES_NS)));
        assert!(is_queries_part(&part(OLD_QUERIES_NS)));
        assert!(!is_queries_part(&part("urn:example:other")));
        assert!(!is_queries_part(&format!("<other xmlns=\"{QUERIES_NS}\"/>")), "the root must be `queries`");
        assert!(!is_queries_part(&format!("<queries xmlns=\"{QUERIES_NS}\">")), "not well-formed");
        assert!(!is_queries_part(""));
    }

    #[test]
    fn xploresuite_features_and_shape_ext_are_written_in_the_new_namespace() {
        let mut doc = XmlDocument::parse(b"<p:presentation xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"/>").unwrap();
        let root = doc.root_element().unwrap();
        write_features(&mut doc, root, true).unwrap();
        let xml = String::from_utf8(doc.to_bytes()).unwrap();
        assert!(xml.contains(&format!("xmlns:ibis=\"{NS_IBIS}\"")), "{xml}");
        assert!(!xml.contains(OLD_NS_IBIS), "{xml}");
        let shape = shape_xml(&IbisShapeExt::default());
        assert!(shape.contains(NS_IBIS) && !shape.contains(OLD_NS_IBIS), "{shape}");
    }
}
