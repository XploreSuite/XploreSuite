<p align="center"><b>English</b> | <a href="docs/README-ja.md">日本語</a> | <a href="docs/README-zh-CN.md">简体中文</a></p>

# XploreSuite office editor

This folder is the XploreSuite office editor engine: XploreSuite Docs, Sheets and Slides, which
open, edit and save Word (.docx), Excel (.xlsx) and PowerPoint (.pptx) files. It is written in
Rust, runs in the browser (WebGPU) and is served by the XploreSuite server inside the Files app.
The features it implements are listed in [docs/implemented-feature.md](docs/implemented-feature.md).

How to build, install and test XploreSuite is described in the [root README](../README.md)
(see "Requirements", "Build from source" and "Project layout").

Powered by [ibisOffice](https://github.com/ibisjp/ibis-office) v0.8.10 (AGPL-3.0-only, with an
attribution term under section 7(b)); the base version, our changes and the full attribution are
in [UPSTREAM.md](../UPSTREAM.md), [NOTICE](../NOTICE), [office/NOTICE](NOTICE) and
[docs/TRADEMARK.md](docs/TRADEMARK.md).
