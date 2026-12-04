// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) ibis inc.
// Additional terms under AGPL-3.0 section 7(b): see NOTICE.
//! New, empty files (ファイル > 新規作成): the smallest packages Office opens,
//! written here (not copied from Office's templates), for the editor to
//! open as it opens a file, so a new file saves as an opened one does.

use crate::{Error, Kind};

const XML: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/// An empty file of `kind`.
pub fn blank_file(kind: Kind) -> Result<Vec<u8>, Error> {
    match kind {
        Kind::Document => zip(&blank_docx_parts()),
        // XploreSuite: new sheets are in the locale's font (`ibis_calc::regional`): the brand's document font (Inter) 11 pt, 游ゴシック in Japanese.
        Kind::Workbook => {
            let r = ibis_calc::regional::current();
            let font = if r.japanese { r.east_asian_font } else { r.body_font };
            crate::csv::workbook_from_with_font("", "Sheet1", ',', Some(&crate::csv::CsvFont { name: font.into(), size_pt: 11.0 }))
        }
        Kind::Presentation => crate::new_file::new_presentation(),
        Kind::Pdf => Ok(b"%PDF-1.4\n%%EOF\n".to_vec()),
    }
}

/// The parts of an empty Word document: one empty paragraph on an A4 page
/// with Word's Japanese defaults (margins 35 mm top and 30 mm elsewhere, a
/// line grid of 18 pt, 10.5 pt text in 游明朝).
/// XploreSuite: that is the Japanese locale's (and nothing set's); another locale (`ibis_calc::regional`) gets Word's defaults
/// for it: Letter or A4 with 1-inch margins, 11 pt text in the bundled font, the locale's language.
fn blank_docx_parts() -> Vec<(&'static str, String)> {
    let r = ibis_calc::regional::current();
    if !r.japanese {
        return regional_docx_parts(r);
    }
    let content_types = format!(
        r#"{XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>"#
    );
    let package_rels = format!(r#"{XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="word/document.xml"/></Relationships>"#);
    let document_rels = format!(
        r#"{XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="{REL}/settings" Target="settings.xml"/></Relationships>"#
    );
    let document = format!(
        r#"{XML}<w:document xmlns:w="{W}" xmlns:r="{R}"><w:body><w:p/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1985" w:right="1701" w:bottom="1701" w:left="1701" w:header="851" w:footer="992" w:gutter="0"/><w:cols w:space="425"/><w:docGrid w:type="lines" w:linePitch="360"/></w:sectPr></w:body></w:document>"#
    );
    let styles = format!(
        r#"{XML}<w:styles xmlns:w="{W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="游明朝" w:eastAsia="游明朝" w:hAnsi="游明朝" w:cs="Times New Roman"/><w:kern w:val="2"/><w:sz w:val="21"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="ja-JP" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:widowControl w:val="0"/><w:jc w:val="both"/></w:pPr></w:style><w:style w:type="character" w:default="1" w:styleId="a0"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style><w:style w:type="table" w:default="1" w:styleId="a1"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="numbering" w:default="1" w:styleId="a2"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/></w:style></w:styles>"#
    );
    let settings = format!(
        r#"{XML}<w:settings xmlns:w="{W}"><w:defaultTabStop w:val="840"/><w:displayHorizontalDrawingGridEvery w:val="0"/><w:displayVerticalDrawingGridEvery w:val="2"/><w:characterSpacingControl w:val="compressPunctuation"/><w:strictFirstAndLastChars/><w:compat><w:spaceForUL/><w:balanceSingleByteDoubleByteWidth/><w:doNotLeaveBackslashAlone/><w:ulTrailSpace/><w:doNotExpandShiftReturn/><w:adjustLineHeightInTable/><w:useFELayout/><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="en-US" w:eastAsia="ja-JP" w:bidi="ar-SA"/></w:settings>"#
    );
    vec![
        ("[Content_Types].xml", content_types),
        ("_rels/.rels", package_rels),
        ("word/document.xml", document),
        ("word/_rels/document.xml.rels", document_rels),
        ("word/styles.xml", styles),
        ("word/settings.xml", settings),
    ]
}

/// XploreSuite: an empty Word document with the defaults of a locale that is not Japanese.
fn regional_docx_parts(r: &ibis_calc::regional::Regional) -> Vec<(&'static str, String)> {
    let mut parts = {
        // The package structure is the same as the Japanese one: only its document, styles and settings change.
        let mut ja = Vec::new();
        for (name, xml) in [
            ("[Content_Types].xml", r#"<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>"#.to_string()),
            ("_rels/.rels", format!(r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="word/document.xml"/></Relationships>"#)),
            ("word/_rels/document.xml.rels", format!(r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="{REL}/settings" Target="settings.xml"/></Relationships>"#)),
        ] {
            ja.push((name, format!("{XML}{xml}")));
        }
        ja
    };
    let (width, height) = if r.letter_paper { (12240, 15840) } else { (11906, 16838) };
    let font = xml_attr(r.body_font);
    let lang = xml_attr(&r.tag);
    let size = r.docx_half_points;
    parts.push((
        "word/document.xml",
        format!(r#"{XML}<w:document xmlns:w="{W}" xmlns:r="{R}"><w:body><w:p/><w:sectPr><w:pgSz w:w="{width}" w:h="{height}"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr></w:body></w:document>"#),
    ));
    parts.push((
        "word/styles.xml",
        format!(
            r#"{XML}<w:styles xmlns:w="{W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="{font}" w:eastAsia="{font}" w:hAnsi="{font}" w:cs="{font}"/><w:kern w:val="2"/><w:sz w:val="{size}"/><w:szCs w:val="{size}"/><w:lang w:val="{lang}" w:eastAsia="{lang}" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/></w:style></w:styles>"#
        ),
    ));
    parts.push((
        "word/settings.xml",
        format!(
            r#"{XML}<w:settings xmlns:w="{W}"><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="{lang}"/></w:settings>"#
        ),
    ));
    parts
}

fn xml_attr(text: &str) -> String {
    text.replace('&', "&amp;").replace('"', "&quot;").replace('<', "&lt;")
}

/// XploreSuite: the office bundle's blank templates (`/office/templates/blank.{docx,xlsx,pptx}`, which the Files app creates new files
/// from): this engine's empty files in [`TEMPLATE_LOCALE`]'s defaults, the brand's document font (Inter), A4. They are committed under
/// office/asset/templates/ (tools/build-office-wasm.sh copies them into the bundle) and a test checks they are what this writes.
pub fn templates() -> Result<Vec<(&'static str, Vec<u8>)>, Error> {
    let mut made = ibis_calc::regional::with_locale(TEMPLATE_LOCALE, || -> Result<Vec<(&'static str, Vec<u8>)>, Error> {
        Ok(vec![
            ("blank.docx", blank_file(Kind::Document)?),
            ("blank.xlsx", blank_file(Kind::Workbook)?),
            ("blank.pptx", blank_file(Kind::Presentation)?),
        ])
    })?;
    // Regions that use US Letter (`Regional::letter_paper`: US, CA, MX, PH ...) get a document on Letter; a sheet and a presentation
    // have no paper of their own, so they are the same everywhere.
    made.push(("blank-letter.docx", ibis_calc::regional::with_locale(LETTER_TEMPLATE_LOCALE, || blank_file(Kind::Document))?));
    Ok(made)
}

/// The locale of the Letter-paper document template.
pub const LETTER_TEMPLATE_LOCALE: &str = "en-US";

/// The locale of the bundle's templates: English with A4 paper and day-first dates (the templates are the same for every user).
pub const TEMPLATE_LOCALE: &str = "en-GB";

fn zip(parts: &[(&str, String)]) -> Result<Vec<u8>, Error> {
    let mut writer = ibis_ooxml::zip::Writer::new();
    for (name, xml) in parts {
        writer.add(name, ibis_ooxml::zip::EntryMeta::default(), xml.as_bytes()).map_err(|e| Error::new(format!("{e}")))?;
    }
    writer.finish().map_err(|e| Error::new(format!("{e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// office/asset/templates/blank.* are this engine's empty files ([`templates`]). `XS_WRITE_TEMPLATES=1 cargo test -p ibis-formats
    /// --lib blank::tests::bundle_templates` writes them again after a change to what a new file is.
    #[test]
    fn bundle_templates_are_the_engines() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../asset/templates");
        let made = templates().unwrap();
        // The same bytes each time (no clock in the packages).
        assert_eq!(made, templates().unwrap());
        if std::env::var_os("XS_WRITE_TEMPLATES").is_some() {
            std::fs::create_dir_all(&dir).unwrap();
            for (name, bytes) in &made {
                std::fs::write(dir.join(name), bytes).unwrap();
            }
        }
        for (name, bytes) in &made {
            let committed = std::fs::read(dir.join(name)).unwrap_or_else(|_| panic!("office/asset/templates/{name} missing: XS_WRITE_TEMPLATES=1"));
            assert!(&committed == bytes, "office/asset/templates/{name} is not the engine's blank file: XS_WRITE_TEMPLATES=1 cargo test -p ibis-formats --lib bundle_templates");
        }
        // Each opens, in the brand's document font, on A4.
        let docx = crate::open(made[0].1.clone()).unwrap();
        let flow = docx.presentation.flow.as_deref().unwrap();
        assert_eq!((flow.page.size.width, flow.page.size.height), (11906 * 635, 16838 * 635));
        for (name, bytes) in &made {
            crate::open(bytes.clone()).unwrap_or_else(|e| panic!("{name}: {e}"));
        }
        let letter = crate::open(made.iter().find(|(n, _)| *n == "blank-letter.docx").unwrap().1.clone()).unwrap();
        let flow = letter.presentation.flow.as_deref().unwrap();
        assert_eq!((flow.page.size.width, flow.page.size.height), (12240 * 635, 15840 * 635));
        ibis_calc::regional::with_locale(TEMPLATE_LOCALE, || {
            let parts = blank_docx_parts();
            let styles = &parts.iter().find(|(n, _)| *n == "word/styles.xml").unwrap().1;
            assert!(styles.contains(&format!("w:ascii=\"{}\"", ibis_calc::xploresuite_brand::DOCUMENT_FONT)), "{styles}");
        });
        // The app's defaults were not changed by making them.
        assert!(ibis_calc::regional::current().japanese || ibis_calc::regional::current().tag != TEMPLATE_LOCALE);
    }

    /// A new document opens as a Word document of one empty A4 page, and
    /// typing into it saves and reads back.
    #[test]
    fn blank_document_opens_and_saves() {
        use ibis_doc_model::{Block, Command, Document, FlowCommand, FlowPos};
        let data = blank_file(Kind::Document).unwrap();
        let opened = crate::open(data.clone()).unwrap();
        let flow = opened.presentation.flow.as_deref().expect("a flow document");
        assert_eq!(flow.page.size.width, 11906 * 635);
        assert_eq!(flow.page.size.height, 16838 * 635);
        assert_eq!(flow.body.len(), 1);
        let Block::Paragraph(p) = &flow.body[0] else { panic!("a paragraph") };
        let mut document = Document::new(opened.presentation.clone());
        document.execute(vec![Command::Flow(FlowCommand::InsertText { at: FlowPos::new(p.id, 0), text: "新しい文書".into(), format: None })]).unwrap();
        let saved = opened.source.save(document.presentation(), crate::SaveOptions::default()).unwrap();
        let reread = crate::read(&saved).unwrap();
        let Block::Paragraph(p) = &reread.flow.as_deref().unwrap().body[0] else { panic!("a paragraph") };
        assert_eq!(p.text(), "新しい文書");
        // Saved unchanged: the same file.
        assert_eq!(opened.source.save(&opened.presentation, crate::SaveOptions::default()).unwrap(), data);
    }

    /// XploreSuite: a new document, workbook and presentation saved after a change name the product in docProps/app.xml
    /// (`<Application>`); saved unchanged, the file stays the very file (no stamp). Run by tests/ibis-branding-check.sh.
    #[test]
    fn xploresuite_saved_files_name_the_product() {
        let app = ibis_doc_model::xploresuite_brand::APP_NAME;
        let application = |bytes: &[u8]| -> String {
            let package = ibis_ooxml::Package::open(bytes.to_vec()).unwrap();
            let xml = String::from_utf8(package.read("docProps/app.xml").expect("docProps/app.xml")).unwrap();
            let start = xml.find("<Application>").expect("an Application element") + "<Application>".len();
            xml[start..start + xml[start..].find("</Application>").unwrap()].to_string()
        };
        for kind in [Kind::Document, Kind::Workbook, Kind::Presentation] {
            let opened = crate::open(blank_file(kind).unwrap()).unwrap();
            let mut changed = opened.presentation.clone();
            let title = Some("XploreSuite metadata check".to_string());
            match kind {
                Kind::Document => std::sync::Arc::make_mut(changed.flow.as_mut().unwrap()).properties.title = title,
                Kind::Workbook => std::sync::Arc::make_mut(changed.workbook.as_mut().unwrap()).properties.title = title,
                _ => changed.properties.title = title,
            }
            let saved = opened.source.save(&changed, crate::SaveOptions::default()).unwrap();
            assert_eq!(application(&saved), app, "{kind:?}");
        }
    }

    /// XploreSuite: the ODF and XLS writers name the product, not ibisOffice.
    #[test]
    fn xploresuite_writers_name_the_product() {
        // The source of the writers (a cheap guard: the generators are strings in the code).
        for (file, text) in [("odp_write.rs", include_str!("../../ibis-odf/src/odp_write.rs")), ("xls_write.rs", include_str!("xls_write.rs"))] {
            assert!(!text.contains("<meta:generator>ibisOffice") && !text.contains("b\"ibis\""), "{file}");
        }
    }

    /// A new workbook opens with one empty sheet.
    #[test]
    fn blank_workbook_opens() {
        let opened = crate::open(blank_file(Kind::Workbook).unwrap()).unwrap();
        assert_eq!(opened.presentation.slides.len(), 1);
    }
}
