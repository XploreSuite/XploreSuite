# Upstream files XploreSuite does not use

Kept for reference and for diffing against upstream releases (`tools/port-upstream.sh`). Nothing
here is built, packaged or run.

| File | Why it is not used |
|---|---|
| `install.sh` | Upstream's installer downloads the latest **upstream** release binary from `github.com/stalwartlabs/stalwart/releases/latest/download`, which is built with the `enterprise` (SEL) feature and is not XploreSuite. An XploreSuite installer must install the XploreSuite build instead. Moved here unchanged (2026-12-03, see `docs/egress.md`). |
