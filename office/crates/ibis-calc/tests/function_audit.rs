// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) ibis inc.
// Additional terms under AGPL-3.0 section 7(b): see NOTICE.
//! XLSX-AUDIT-001〜003: the worksheet functions of Excel's alphabetical list
//! (the `XLSX-FN-*` entries of `tasks/doc/todo-xlsx.md`, 521 names) and the
//! functions this engine has, by name: every name of the list has a
//! calculation unless the entry says it is out of scope (the user's decision
//! of 2026-10-07: cube, add-in, web and service functions), and what the
//! engine has beyond the list includes internal and ibisOffice-specific functions.
use std::collections::BTreeSet;

/// The upstream list (upstream's tasks/doc/todo-xlsx.md, test/coverage/xlsx-functions.tsv). XploreSuite: this repository does not carry those
/// trees; a test whose list is absent prints a SKIP line and passes.
fn upstream(path: &str) -> Option<String> {
    let full = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    let text = std::fs::read_to_string(&full).ok();
    if text.is_none() {
        eprintln!("SKIP: {} is not in this repository (upstream fixture)", full.display());
    }
    text
}

fn official() -> Option<(BTreeSet<String>, BTreeSet<String>)> {
    let text = upstream("../../tasks/doc/todo-xlsx.md")?;
    let (mut all, mut out_of_scope) = (BTreeSet::new(), BTreeSet::new());
    for line in text.lines() {
        let Some(rest) = line.strip_prefix("- [").and_then(|l| l.get(3..)) else { continue };
        let Some(id) = rest.strip_prefix("`XLSX-FN-").and_then(|r| r.split('`').next()) else { continue };
        let name = id.replace('_', ".");
        if line.contains("【対象外】") {
            out_of_scope.insert(name.clone());
        }
        all.insert(name);
    }
    Some((all, out_of_scope))
}

/// The names with no calculation yet (none: the exponential triple smoothing functions are in `functions/ets.rs`).
const NOT_YET: [&str; 0] = [];

#[test]
fn every_function_of_the_official_list_has_a_calculation_unless_it_is_out_of_scope() {
    let Some((all, out_of_scope)) = official() else { return };
    assert_eq!(all.len(), 521, "the list of the todo");
    let have: BTreeSet<String> = xs_calc::functions::implemented().into_iter().map(str::to_string).collect();
    let missing: Vec<&str> = all.iter().filter(|n| !have.contains(*n) && !out_of_scope.contains(*n)).map(String::as_str).collect();
    assert_eq!(missing, NOT_YET, "the names with no calculation");
    // What is out of scope is the user's decision, one by one.
    assert!(out_of_scope.len() >= 10, "{out_of_scope:?}");
}

#[test]
fn functions_beyond_the_official_list_are_explicitly_allowed() {
    let Some((all, _)) = official() else { return };
    let beyond: BTreeSet<String> = xs_calc::functions::implemented().into_iter().map(str::to_string).filter(|n| !all.contains(n)).collect();
    println!("beyond the list: {beyond:?}");
    let allowed: BTreeSet<&str> = ["ANCHORARRAY", "SINGLE", "ECMA.CEILING", "FIELDVALUE", "PY", "COPILOT", "DATESTRING", "NUMBERSTRING", "XS.FIELDMATCH", "XS.RECORDMATCH"].into_iter().collect();
    let unexpected: Vec<&String> = beyond.iter().filter(|n| !allowed.contains(n.as_str())).collect();
    assert!(unexpected.is_empty(), "{unexpected:?}");
}

#[test]
fn the_coverage_tests_function_table_differs_from_the_list_by_known_names() {
    // 526 names there, 521 in the list: 7 only there (what the engine uses
    // inside and the PY/COPILOT/FIELDVALUE forms of the services) and 2 only
    // in the list (JIS, whose tests are the width suite's, and EUROCONVERT, an add-in).
    let Some(text) = upstream("../../test/coverage/xlsx-functions.tsv") else { return };
    let table: BTreeSet<String> = text.lines().skip(1).filter_map(|l| l.split('\t').next()).map(str::to_string).collect();
    let Some((all, _)) = official() else { return };
    assert_eq!(table.len(), 526);
    let only_table: Vec<&str> = table.iter().filter(|n| !all.contains(*n)).map(String::as_str).collect();
    let only_list: Vec<&str> = all.iter().filter(|n| !table.contains(*n)).map(String::as_str).collect();
    assert_eq!(only_table, ["ANCHORARRAY", "COPILOT", "DATESTRING", "FIELDVALUE", "NUMBERSTRING", "PY", "SINGLE"]);
    assert_eq!(only_list, ["EUROCONVERT", "JIS"]);
}
