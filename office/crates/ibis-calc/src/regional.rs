// SPDX-License-Identifier: AGPL-3.0-only
//! XploreSuite: the regional defaults of new documents and of the sheet's number entry, from the user's locale (a BCP 47 tag such as
//! `en-IN`, `en-US`, `de-DE`, `ja-JP`; the browser's `navigator.languages`, set by the app at start with [`set_locale`]).
//!
//! What follows the locale: the currency of the Sheets currency button and of the number formats list, the order a typed date is read in
//! (`3/4/2026` is 4 March in en-IN, March 4 in en-US), the date codes the sheet gives typed dates, today's date (Ctrl+;) and the
//! formula bar, the font and size of new documents, sheets and presentations, the paper and margins of a new document.
//!
//! Number format codes keep the file format's invariant `,` and `.` (they are saved in the file, and Excel reads them so in every locale):
//! the separators shown are not regional in this editor.
//!
//! Nothing set (desktop builds and the upstream tests): the upstream defaults, which are Japanese (¥, year/month/day, 游ゴシック, A4).

use std::sync::RwLock;

use crate::input::DateOrder;

/// The font new files are written in where the locale is not Japanese: the brand's document font (brand.json office.documentFont,
/// Inter), whose TrueType faces the browser build loads into its text system (and the PDF embeds), so that what is typed is drawn in
/// the font the file names. The Japanese locale keeps its own fonts (its script needs them).
pub const BUNDLED_FONT: &str = crate::xploresuite_brand::DOCUMENT_FONT;

#[derive(Clone, Debug, PartialEq)]
pub struct Regional {
    /// The locale tag as given (`en-IN`), or `ja-JP` for the upstream defaults.
    pub tag: String,
    /// Japanese locale (or nothing set): the upstream Japanese defaults for fonts, layout and date words.
    pub japanese: bool,
    /// The currency symbol of the currency button (`₹`, `$`, `€`) and its decimal places.
    pub currency_symbol: &'static str,
    pub currency_decimals: usize,
    /// ISO 4217 code (`INR`): the label of the currency button's own line when the list has none for it.
    pub currency_code: &'static str,
    /// The currency (`"₹"#,##0.00;"₹"\-#,##0.00`) and accounting formats of that currency (the number formats list, the button).
    pub currency_format: &'static str,
    pub accounting_format: &'static str,
    /// How a typed date with a short first number is read.
    pub date_order: DateOrder,
    /// The short date code (`dd/mm/yyyy`, `m/d/yyyy`, `yyyy/m/d`).
    pub short_date: &'static str,
    /// A long date code (`d mmmm yyyy`; Japanese `yyyy"年"m"月"d"日"`).
    pub long_date: &'static str,
    /// A typed day of this year without its year (`9/30`): `d-mmm` (Japanese `m"月"d"日"`).
    pub day_month: &'static str,
    /// The short date and a time (`dd/mm/yyyy h:mm`).
    pub short_date_time: &'static str,
    /// Fonts of new files: body text, headings, and the size of a document's body text in half-points.
    pub body_font: &'static str,
    pub heading_font: &'static str,
    pub east_asian_font: &'static str,
    pub east_asian_heading_font: &'static str,
    pub docx_half_points: u32,
    /// US Letter (US, Canada, Mexico, Philippines …) or A4.
    pub letter_paper: bool,
}

impl Regional {
    /// The upstream defaults (Japanese).
    pub fn upstream() -> Self {
        Self::japanese("ja-JP".into())
    }

    fn japanese(tag: String) -> Self {
        Regional {
            tag,
            japanese: true,
            currency_symbol: "¥",
            currency_decimals: 0,
            currency_code: "JPY",
            currency_format: "\"¥\"#,##0;\"¥\"\\-#,##0",
            accounting_format: "_ \"¥\"* #,##0_ ;_ \"¥\"* \\-#,##0_ ;_ \"¥\"* \"-\"_ ;_ @_ ",
            date_order: DateOrder::Mdy,
            short_date: "yyyy/m/d",
            long_date: "yyyy\"年\"m\"月\"d\"日\"", // i18n-ok（表示形式の書式コード（ファイルに保存される値））
            day_month: "m\"月\"d\"日\"", // i18n-ok（表示形式の書式コード）
            short_date_time: "yyyy/m/d h:mm",
            body_font: "游明朝",           // i18n-ok（文書の中のフォント名）
            heading_font: "游ゴシック",    // i18n-ok（文書の中のフォント名）
            east_asian_font: "游ゴシック", // i18n-ok（文書の中のフォント名）
            east_asian_heading_font: "游ゴシック Light", // i18n-ok（文書の中のフォント名）
            docx_half_points: 21,
            letter_paper: false,
        }
    }

    /// The defaults of `tag` (a BCP 47 tag: language, optional script, optional region; `_` is taken as `-`).
    pub fn for_tag(tag: &str) -> Self {
        let tag = tag.trim().replace('_', "-");
        let mut parts = tag.split('-').filter(|p| !p.is_empty());
        let language = parts.next().unwrap_or("").to_ascii_lowercase();
        let region = parts.find(|p| p.len() == 2 || (p.len() == 3 && p.bytes().all(|b| b.is_ascii_digit()))).map(|p| p.to_ascii_uppercase());
        // A language alone stands for its main region.
        let region = region.unwrap_or_else(|| {
            match language.as_str() {
                "ja" => "JP",
                "en" => "US",
                "de" => "DE",
                "fr" => "FR",
                "es" => "ES",
                "it" => "IT",
                "nl" => "NL",
                "pt" => "PT",
                "hi" | "bn" | "ta" | "te" | "mr" | "gu" | "kn" | "ml" | "pa" | "or" => "IN",
                "zh" => "CN",
                "ko" => "KR",
                "ru" => "RU",
                "pl" => "PL",
                "sv" => "SE",
                "nb" | "nn" | "no" => "NO",
                "da" => "DK",
                "fi" => "FI",
                "tr" => "TR",
                _ => "",
            }
            .to_string()
        });
        if language == "ja" {
            return Self::japanese(tag);
        }
        let (currency_symbol, currency_decimals, currency_code) = currency(&region);
        let (date_order, short_date) = match region.as_str() {
            "US" | "PH" | "FM" | "MH" | "PW" => (DateOrder::Mdy, "m/d/yyyy"),
            "CN" | "TW" | "HK" if language == "zh" => (DateOrder::Ymd, "yyyy/m/d"),
            "KR" | "HU" | "LT" | "SE" | "CA" if !(region == "CA" && language == "en") => (DateOrder::Ymd, "yyyy-mm-dd"),
            "CA" => (DateOrder::Dmy, "d/m/yyyy"),
            "DE" | "AT" | "CH" | "RU" | "PL" | "CZ" | "SK" | "FI" | "NO" | "DK" | "TR" | "UA" | "RO" | "BG" | "HR" | "SI" | "RS" | "EE" | "LV" | "IS" => (DateOrder::Dmy, "d.m.yyyy"),
            "NL" | "BE" if language == "nl" => (DateOrder::Dmy, "d-m-yyyy"),
            _ => (DateOrder::Dmy, "d/m/yyyy"),
        };
        let long_date = if date_order == DateOrder::Mdy { "mmmm d, yyyy" } else { "d mmmm yyyy" };
        Regional {
            tag,
            japanese: false,
            currency_symbol,
            currency_decimals,
            currency_code,
            currency_format: Box::leak(currency_code_format(currency_symbol, currency_decimals).into_boxed_str()),
            accounting_format: Box::leak(accounting_code(currency_symbol, currency_decimals).into_boxed_str()),
            date_order,
            short_date,
            long_date,
            day_month: "d-mmm",
            short_date_time: Box::leak(format!("{short_date} h:mm").into_boxed_str()),
            body_font: BUNDLED_FONT,
            heading_font: BUNDLED_FONT,
            east_asian_font: "",
            east_asian_heading_font: "",
            docx_half_points: 22,
            letter_paper: matches!(region.as_str(), "US" | "CA" | "MX" | "PH" | "CL" | "CO" | "VE" | "PR" | "GT" | "CR" | "PA" | "DO" | "SV" | "NI" | "HN"),
        }
    }
}

/// The currency of `region` (ISO 3166-1 alpha-2): symbol, decimal places, code. Unknown regions get the US dollar.
fn currency(region: &str) -> (&'static str, usize, &'static str) {
    match region {
        "IN" => ("₹", 2, "INR"),
        "US" | "PR" | "EC" | "SV" | "PA" => ("$", 2, "USD"),
        "CA" => ("$", 2, "CAD"),
        "AU" => ("$", 2, "AUD"),
        "NZ" => ("$", 2, "NZD"),
        "SG" => ("$", 2, "SGD"),
        "HK" => ("$", 2, "HKD"),
        "MX" => ("$", 2, "MXN"),
        "GB" | "IM" | "JE" | "GG" => ("£", 2, "GBP"),
        "DE" | "FR" | "ES" | "IT" | "NL" | "BE" | "AT" | "IE" | "PT" | "FI" | "GR" | "LU" | "SK" | "SI" | "EE" | "LV" | "LT" | "MT" | "CY" | "HR" | "MC" | "SM" | "VA" | "AD" | "ME" | "XK" => ("€", 2, "EUR"),
        "JP" => ("¥", 0, "JPY"),
        "CN" => ("¥", 2, "CNY"),
        "CH" | "LI" => ("CHF", 2, "CHF"),
        "KR" => ("₩", 0, "KRW"),
        "RU" => ("₽", 2, "RUB"),
        "BR" => ("R$", 2, "BRL"),
        "ZA" => ("R", 2, "ZAR"),
        "SE" => ("kr", 2, "SEK"),
        "NO" => ("kr", 2, "NOK"),
        "DK" => ("kr.", 2, "DKK"),
        "PL" => ("zł", 2, "PLN"),
        "CZ" => ("Kč", 2, "CZK"),
        "TR" => ("₺", 2, "TRY"),
        "IL" => ("₪", 2, "ILS"),
        "AE" => ("AED", 2, "AED"),
        "SA" => ("SAR", 2, "SAR"),
        "PK" => ("Rs", 2, "PKR"),
        "LK" => ("Rs", 2, "LKR"),
        "NP" => ("Rs", 2, "NPR"),
        "BD" => ("৳", 2, "BDT"),
        "ID" => ("Rp", 0, "IDR"),
        "MY" => ("RM", 2, "MYR"),
        "TH" => ("฿", 2, "THB"),
        "VN" => ("₫", 0, "VND"),
        "PH" => ("₱", 2, "PHP"),
        "NG" => ("₦", 2, "NGN"),
        "KE" => ("KSh", 2, "KES"),
        "TW" => ("NT$", 2, "TWD"),
        "UA" => ("₴", 2, "UAH"),
        _ => ("$", 2, "USD"),
    }
}

static CURRENT: RwLock<Option<&'static Regional>> = RwLock::new(None);

/// Use the defaults of the user's locale: the first of `tags` (most preferred first) that is a tag; none, the upstream defaults.
pub fn set_locale<S: AsRef<str>>(tags: &[S]) {
    let regional = tags.iter().map(|t| t.as_ref().trim()).find(|t| !t.is_empty() && t.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')).map(Regional::for_tag);
    // Leaked once per call: the app sets the locale at start (and again only if the host changes it).
    let leaked: Option<&'static Regional> = regional.map(|r| &*Box::leak(Box::new(r)));
    if let Ok(mut current) = CURRENT.write() {
        *current = leaked;
    }
}

thread_local! {
    /// The defaults [`with_locale`] sets for this thread only (over the app's).
    static OVERRIDE: std::cell::Cell<Option<&'static Regional>> = const { std::cell::Cell::new(None) };
}

/// Runs `f` with the defaults of `tag` on this thread only (the app's, and other threads', stay): what makes a file of a given locale
/// without changing the app's, e.g. the office bundle's blank templates (ibis-formats `blank::templates`).
pub fn with_locale<R>(tag: &str, f: impl FnOnce() -> R) -> R {
    let regional: &'static Regional = Box::leak(Box::new(Regional::for_tag(tag)));
    let before = OVERRIDE.with(|o| o.replace(Some(regional)));
    struct Restore(Option<&'static Regional>);
    impl Drop for Restore {
        fn drop(&mut self) {
            OVERRIDE.with(|o| o.set(self.0));
        }
    }
    let _restore = Restore(before);
    f()
}

/// The defaults in use.
pub fn current() -> &'static Regional {
    static UPSTREAM: std::sync::OnceLock<Regional> = std::sync::OnceLock::new();
    if let Some(r) = OVERRIDE.with(|o| o.get()) {
        return r;
    }
    CURRENT.read().ok().and_then(|c| *c).unwrap_or_else(|| UPSTREAM.get_or_init(Regional::upstream))
}

/// The accounting format of `symbol` with `decimals` places, as the currency button writes it.
pub fn accounting_code(symbol: &str, decimals: usize) -> String {
    let places = if decimals == 0 { String::new() } else { format!(".{}", "0".repeat(decimals)) };
    let dash = if decimals == 0 { "\"-\"".to_string() } else { format!("\"-\"{}", "?".repeat(decimals)) };
    format!("_ \"{symbol}\"* #,##0{places}_ ;_ \"{symbol}\"* \\-#,##0{places}_ ;_ \"{symbol}\"* {dash}_ ;_ @_ ")
}

/// The currency format (symbol before the number, the minus after the symbol) of the locale's currency.
pub fn currency_code_format(symbol: &str, decimals: usize) -> String {
    let places = if decimals == 0 { String::new() } else { format!(".{}", "0".repeat(decimals)) };
    format!("\"{symbol}\"#,##0{places};\"{symbol}\"\\-#,##0{places}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locales_give_their_currency_dates_and_fonts() {
        let r = Regional::for_tag("en-IN");
        assert_eq!((r.currency_symbol, r.currency_decimals, r.date_order, r.short_date), ("₹", 2, DateOrder::Dmy, "d/m/yyyy"));
        assert_eq!(r.body_font, BUNDLED_FONT);
        assert!(!r.japanese && !r.letter_paper);
        let r = Regional::for_tag("en-US");
        assert_eq!((r.currency_symbol, r.date_order, r.short_date, r.letter_paper), ("$", DateOrder::Mdy, "m/d/yyyy", true));
        let r = Regional::for_tag("en_GB");
        assert_eq!((r.currency_symbol, r.short_date), ("£", "d/m/yyyy"));
        let r = Regional::for_tag("de-DE");
        assert_eq!((r.currency_symbol, r.short_date), ("€", "d.m.yyyy"));
        let r = Regional::for_tag("ja-JP");
        assert_eq!((r.currency_symbol, r.short_date, r.body_font), ("¥", "yyyy/m/d", "游明朝"));
        assert!(r.japanese);
        // A language alone, and an unknown one.
        assert_eq!(Regional::for_tag("en").currency_symbol, "$");
        assert_eq!(Regional::for_tag("hi").currency_symbol, "₹");
        assert_eq!(Regional::for_tag("xx").currency_symbol, "$");
        assert_eq!(Regional::for_tag("zh-Hans-CN").currency_code, "CNY");
    }

    #[test]
    fn accounting_code_matches_the_currency_button() {
        assert_eq!(accounting_code("¥", 0), "_ \"¥\"* #,##0_ ;_ \"¥\"* \\-#,##0_ ;_ \"¥\"* \"-\"_ ;_ @_ ");
        assert_eq!(currency_code_format("¥", 0), "\"¥\"#,##0;\"¥\"\\-#,##0");
        let up = Regional::upstream();
        assert_eq!((up.currency_format.to_string(), up.accounting_format.to_string()), (currency_code_format("¥", 0), accounting_code("¥", 0)));
        assert_eq!(Regional::for_tag("en-IN").accounting_format, accounting_code("₹", 2));
    }
}
