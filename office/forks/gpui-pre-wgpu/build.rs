// SPDX-License-Identifier: Apache-2.0
// XploreSuite: the WGSL shaders are embedded in the binary without their comments. Comments serve no purpose at run
// time; they carried attribution URLs and notes (the upstream sources keep them, and the licences ship as
// THIRD_PARTY_LICENSES). Line comments and nested block comments are removed, newlines kept so that a shader error
// still points at the right line of the source file.
use std::{env, fs, path::Path};

const SHADERS: &[&str] = &["shaders.wgsl", "shaders_storage.wgsl", "shaders_webgl.wgsl", "shaders_subpixel.wgsl"];

fn strip_comments(src: &str) -> String {
    let bytes = src.as_bytes();
    let mut out = String::with_capacity(src.len());
    let (mut i, mut depth) = (0usize, 0usize);
    while i < bytes.len() {
        if depth == 0 && bytes[i..].starts_with(b"//") {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
        } else if bytes[i..].starts_with(b"/*") {
            depth += 1;
            i += 2;
        } else if depth > 0 && bytes[i..].starts_with(b"*/") {
            depth -= 1;
            i += 2;
        } else {
            let ch = src[i..].chars().next().unwrap();
            if depth == 0 || ch == '\n' {
                out.push(ch);
            }
            i += ch.len_utf8();
        }
    }
    assert_eq!(depth, 0, "unterminated block comment in a WGSL shader");
    out
}

fn main() {
    let out_dir = env::var("OUT_DIR").unwrap();
    for name in SHADERS {
        let src_path = Path::new("src").join(name);
        println!("cargo:rerun-if-changed={}", src_path.display());
        let src = fs::read_to_string(&src_path).unwrap();
        let stripped = strip_comments(&src);
        assert!(!stripped.contains("//") && !stripped.contains("/*"), "{name}: a comment survived");
        fs::write(Path::new(&out_dir).join(name), stripped).unwrap();
    }
    println!("cargo:rerun-if-changed=build.rs");
}
