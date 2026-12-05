// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) ibis inc.
// Additional terms under AGPL-3.0 section 7(b): see NOTICE.
//! Helpers over `roxmltree` that match elements and attributes by local name.
//!
//! OOXML element names are unique enough per context that the namespace
//! prefix never needs checking, and matching by local name keeps the reader
//! independent of the prefixes a producer chose.

use roxmltree::Node;

pub(crate) fn elements<'a, 'i>(node: Node<'a, 'i>) -> impl Iterator<Item = Node<'a, 'i>> {
    node.children().filter(Node::is_element)
}

pub(crate) fn child<'a, 'i>(node: Node<'a, 'i>, name: &str) -> Option<Node<'a, 'i>> {
    elements(node).find(|n| n.tag_name().name() == name)
}

pub(crate) fn children<'a, 'i>(node: Node<'a, 'i>, name: &'static str) -> impl Iterator<Item = Node<'a, 'i>> {
    elements(node).filter(move |n| n.tag_name().name() == name)
}

/// Follow a path of child element names.
pub(crate) fn path<'a, 'i>(node: Node<'a, 'i>, names: &[&str]) -> Option<Node<'a, 'i>> {
    names.iter().try_fold(node, |n, name| child(n, name))
}

/// An attribute by local name, whatever its namespace (`r:embed` is "embed").
pub(crate) fn attr<'a>(node: Node<'a, '_>, name: &str) -> Option<&'a str> {
    node.attributes().find(|a| a.name() == name).map(|a| a.value())
}

pub(crate) fn attr_i64(node: Node, name: &str) -> Option<i64> {
    attr(node, name)?.trim().parse().ok()
}

pub(crate) fn attr_bool(node: Node, name: &str) -> Option<bool> {
    bool_value(attr(node, name)?)
}

fn bool_value(value: &str) -> Option<bool> {
    match value {
        "1" | "true" | "on" => Some(true),
        "0" | "false" | "off" => Some(false),
        _ => None,
    }
}

/// XploreSuite: [`attr_bool`] of an attribute of our own, or of the attribute of the same meaning earlier builds wrote under
/// the upstream product's name (recognised by its fingerprint, `xs_calc::legacy`).
pub(crate) fn attr_bool_or_legacy(node: Node, name: &str, legacy: xs_calc::legacy::Legacy) -> Option<bool> {
    attr_bool(node, name).or_else(|| bool_value(node.attributes().find(|a| legacy.is(a.name()))?.value()))
}

/// The position of `node` from the root element: its index among its
/// parent's element children, at each level. `xs_ooxml`'s tree finds the
/// same element by it (`XmlDocument::by_path`), which is how the writer
/// finds what a reader read.
pub(crate) fn element_path(node: Node) -> Vec<u32> {
    let mut path = Vec::new();
    let mut at = node;
    while let Some(parent) = at.parent() {
        if !parent.is_element() {
            break;
        }
        path.push(elements(parent).position(|c| c == at).unwrap_or(0) as u32);
        at = parent;
    }
    path.reverse();
    path
}

#[cfg(test)]
mod xploresuite_legacy_tests {
    use xs_calc::legacy::{EMPTY_ROWS_AS_SAVED, ROWS_AS_SAVED};

    use super::attr_bool_or_legacy;

    /// A sheet converted from an .xls and saved by an earlier build keeps the attributes it was given then, under the upstream
    /// product's name: they still mean what they meant. The names written now are ours.
    #[test]
    fn row_attributes_of_earlier_builds_are_read() {
        let old = |name: &str| ["ib", "is", name].concat();
        let earlier = format!(r#"<sheetFormatPr defaultRowHeight="13.5" {}="1" {}="1"/>"#, old("EmptyRowsAsSaved"), old("RowsAsSaved"));
        let now = r#"<sheetFormatPr defaultRowHeight="13.5" xsEmptyRowsAsSaved="1" xsRowsAsSaved="1"/>"#;
        let neither = r#"<sheetFormatPr defaultRowHeight="13.5"/>"#;
        for (xml, expected) in [(earlier.as_str(), Some(true)), (now, Some(true)), (neither, None)] {
            let doc = roxmltree::Document::parse(xml).unwrap();
            let f = doc.root_element();
            assert_eq!(attr_bool_or_legacy(f, "xsEmptyRowsAsSaved", EMPTY_ROWS_AS_SAVED), expected, "{xml}");
            assert_eq!(attr_bool_or_legacy(f, "xsRowsAsSaved", ROWS_AS_SAVED), expected, "{xml}");
            let rule = crate::xlsx::default_row_rule(Some(f));
            assert_eq!(rule == xs_doc_model::DefaultRowRule::AsSaved, expected == Some(true), "{xml}");
        }
    }
}
