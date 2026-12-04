// SPDX-License-Identifier: AGPL-3.0-only
use std::env;
use std::fs;
use std::path::Path;

// XploreSuite: the web bundles embedded by src/lib.rs. Copied from
// <repo>/build/web/ (XPLORESUITE_WEB_DIR overrides); a bundle not built yet is embedded as an
// empty file, so protocol-only builds and `cargo test` work without the web build.
const XPLORESUITE_WEB_BUNDLES: [&str; 2] = ["xploresuite-web.zip", "xploresuite-office.zip"];

fn xploresuite_web_bundles(out_dir: &Path) {
    println!("cargo:rerun-if-env-changed=XPLORESUITE_WEB_DIR");
    let dir = env::var_os("XPLORESUITE_WEB_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            Path::new(&env::var("CARGO_MANIFEST_DIR").unwrap()).join("../../../build/web")
        });
    // watch the folder (a bundle appearing) and each bundle that exists (rebuilt in place);
    // never a missing path, which would rerun this script on every build
    let _ = fs::create_dir_all(&dir);
    println!("cargo:rerun-if-changed={}", dir.display());
    for name in XPLORESUITE_WEB_BUNDLES {
        let src = dir.join(name);
        if src.exists() {
            println!("cargo:rerun-if-changed={}", src.display());
        }
        let contents = fs::read(&src).unwrap_or_default();
        if contents.is_empty() {
            println!(
                "cargo:warning=XploreSuite web bundle {} not found: this binary serves no {name} (run ./build.sh)",
                src.display()
            );
        }
        let dst = out_dir.join(name);
        if fs::read(&dst).ok().as_deref() != Some(contents.as_slice()) {
            fs::write(&dst, &contents).expect("Failed to write web bundle");
        }
    }
}

fn main() {
    xploresuite_web_bundles(Path::new(&env::var("OUT_DIR").unwrap()));
}
