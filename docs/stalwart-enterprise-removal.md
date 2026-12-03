# Stalwart Enterprise (SEL) code removal

XploreSuite uses Stalwart under **AGPL-3.0-only**. Stalwart v1.2.2 is dual-licensed
(`AGPL-3.0-only OR <SEL id>`; `<SEL id>` stands for the SPDX identifier of the SEL (Stalwart Enterprise License); this repository never spells it out (`tests/license-check.sh` fails on it)), but part of its source is licensed **only** under the
proprietary Stalwart Enterprise License (`<SEL id>`) and is compiled by the default
`enterprise` Cargo feature. On the owner's instruction, all SEL-only code is removed **before**
Stalwart code enters XploreSuite: `vendor/stalwart` is a snapshot of the stripped tree, and no
XploreSuite commit has ever contained SEL-only code (`tests/license-check.sh --history`).

Base: tag `v1.2.2`, commit `9944df8083af24022c64d586dd6ac949781ad6e2`.
Stripped tree: commit `a93dbb147b770347cf250176dce0e960e7644fda` on branch `xploresuite` of the
local-only mirror `../xploresuite-upstream/stalwart` (next to the repository root) (tree
`d35ff747759104cdf75329b635897fe01cebe069`). `tools/strip-stalwart-enterprise.sh v1.2.2`
reproduces the identical tree. The upstream history, which contains SEL code, stays in that
mirror and is never part of XploreSuite.

## How code was classified

Stalwart marks licensing with SPDX comments in two ways:

| Marker | Meaning | Action |
|---|---|---|
| File header `SPDX-License-Identifier: AGPL-3.0-only OR <SEL id>` | dual-licensed file | **kept** (used under AGPL); since 2026-12-03 the header is relabelled to `AGPL-3.0-only` (see below) |
| File header `SPDX-License-Identifier: <SEL id>` (often with "is NOT open source software") | SEL-only file | **deleted** (`git rm`) |
| `// SPDX-SnippetBegin` ... `// SPDX-License-Identifier: <SEL id>` ... `// SPDX-SnippetEnd` inside a dual file | SEL-only snippet | **removed** (snippet lines deleted) |
| Snippet with another licence (one MIT snippet in `common/src/telemetry/tracers/journald.rs`) | third-party code | kept |
| `#[cfg(feature = "enterprise")]` outside any SEL snippet, in a dual file | dual-licensed code, now dead | **kept** (see below) |
| `cfg(not(feature = "enterprise"))` / `cfg_attr(not(feature = "enterprise"), ...)` | the AGPL fallback paths | kept, and now always compiled in |

Classification used the first SPDX identifier in each file's leading comment, exactly as
upstream's own tool `resources/scripts/ossify.py` (AGPL-3.0-only, maintained by Stalwart Labs to
produce their open-source edition) does. The strip was performed **with that upstream script**
so it can be re-run identically after every rebase.

## Inventory (at v1.2.2, before the strip)

- Tracked files with an SPDX header: 2,411. Header licences: 2,329 dual
  (`AGPL-3.0-only OR <SEL id>`), **69 SEL-only**, 9 `Apache-2.0 OR MIT`,
  2 `Unlicense OR MIT`, plus a few `AGPL-3.0-only` / `MIT` scripts.
- SEL-only snippets inside dual files: **2,191 snippets in 162 `.rs` files**
  (2,195 `SPDX-SnippetBegin` markers in `.rs` files; the remainder are not SEL, e.g. the MIT journald snippet).
- `cfg(... feature = "enterprise" ...)` sites in `.rs` files: **3,375 in 170 files** before the strip,
  **203 in 80 files** after it (the rest were inside SEL snippets). Of the 203 survivors:
  92 `cfg_attr(not(feature = "enterprise"), ...)`, 90 `cfg(not(feature = "enterprise"))`,
  17 positive `cfg(feature = "enterprise")` / `cfg(all(feature = "enterprise", ...))`, plus a few multi-line forms.
- `enterprise` feature definitions: 25 `Cargo.toml` files (`main` enabled it in `default`).
- Licence text: `LICENSES/<SEL id>.txt`.
- Non-Rust files mentioning `<SEL id>` (README, install.sh, i18n.yml, migration scripts,
  `license =` fields of 11 crates, OpenAPI spec): all are the dual identifier or prose, **kept**.

## AGPL-only relabel (2026-12-03)

Upstream offers the dual-licensed code under either licence; XploreSuite elects and distributes it
under AGPL-3.0-only only. To say so in every file, `tools/relabel-agpl-only.py` rewrites each dual
expression `AGPL-3.0-only OR <SEL id>` to `AGPL-3.0-only`: 2,341 files of the stripped v1.2.2 tree
(SPDX file headers, the `license` field of 11 `Cargo.toml` files, `api/v1/openapi.yml`), plus our
`README.md`. Copyright lines are unchanged. It is step 7 of `tools/strip-stalwart-enterprise.sh`, so
every port reproduces it. The remaining literal mentions were reworded by hand (`README.md`,
upstream's `resources/scripts/ossify.py` now assembles the identifier at run time), and
`tests/license-check.sh` now fails on any mention of the identifier in tracked files except the
election sentence in `vendor/stalwart/MODIFICATIONS.md` and `vendor/webui/MODIFICATIONS.md`.
Upstream's `install.sh` (it installs the upstream enterprise release binary) is removed by strip
step 3c; the earlier copy in `.upstream-unused/` was moved out of the tree to
`quarantine/stalwart-upstream-unused/` (git-ignored).

### SEL snippets removed, per crate

| Crate | Files | Snippets |
|---|---:|---:|
| common | 38 | 174 |
| coordinator | 1 | 1 |
| dav | 6 | 18 |
| directory | 2 | 2 |
| email | 8 | 22 |
| exchange | 9 | 19 |
| groupware | 5 | 10 |
| http | 5 | 19 |
| imap | 3 | 4 |
| jmap | 21 | 78 |
| jmap-proto | 1 | 1 |
| main | 2 | 13 |
| managesieve | 1 | 1 |
| registry | 11 | 1,522 |
| services | 15 | 46 |
| smtp | 6 | 25 |
| spam-filter | 2 | 3 |
| store | 22 | 102 |
| trc | 3 | 130 |
| utils | 1 | 1 |
| **Total** | **162** | **2,191** |

Most registry/trc snippets are in generated files (`registry/src/schema/*_impl.rs`,
`trc/src/event/enums_impl.rs`). Git's default diff shows these as large rewrites; with
`--patience` they are pure deletions (no line added anywhere except the two crate-root stubs).

## Removed paths (68)

SEL-only files, deleted with `git rm`:

```
LICENSES/<SEL id>.txt
crates/common/src/enterprise/ai/anthropic.rs
crates/common/src/enterprise/ai/config.rs
crates/common/src/enterprise/ai/error.rs
crates/common/src/enterprise/ai/gemini.rs
crates/common/src/enterprise/ai/limits.rs
crates/common/src/enterprise/ai/mod.rs
crates/common/src/enterprise/ai/ollama.rs
crates/common/src/enterprise/ai/openai.rs
crates/common/src/enterprise/ai/schema.rs
crates/common/src/enterprise/ai/transport.rs
crates/common/src/enterprise/ai/typesafe.rs
crates/common/src/enterprise/ai/verdict.rs
crates/common/src/enterprise/alerts.rs
crates/common/src/enterprise/config.rs
crates/common/src/enterprise/license.rs
crates/common/src/enterprise/logo.rs
crates/common/src/enterprise/mod.rs
crates/common/src/telemetry/metrics/store.rs
crates/common/src/telemetry/metrics/test_data.rs
crates/common/src/telemetry/tracers/store.rs
crates/http/src/api/telemetry.rs
crates/jmap/src/registry/mapping/archived_item.rs
crates/jmap/src/registry/mapping/telemetry.rs
crates/scim-proto/src/attributes.rs
crates/scim-proto/src/etag.rs
crates/scim-proto/src/filter.rs
crates/scim-proto/src/json.rs
crates/scim-proto/src/message/bulk.rs
crates/scim-proto/src/message/error.rs
crates/scim-proto/src/message/list.rs
crates/scim-proto/src/message/mod.rs
crates/scim-proto/src/message/patch.rs
crates/scim-proto/src/message/search.rs
crates/scim-proto/src/path.rs
crates/scim-proto/src/schema/group.rs
crates/scim-proto/src/schema/mod.rs
crates/scim-proto/src/schema/spc.rs
crates/scim-proto/src/schema/user.rs
crates/scim/src/auth.rs
crates/scim/src/bulk.rs
crates/scim/src/context.rs
crates/scim/src/discovery.rs
crates/scim/src/error.rs
crates/scim/src/groups/get.rs
crates/scim/src/groups/mod.rs
crates/scim/src/groups/patch.rs
crates/scim/src/groups/set.rs
crates/scim/src/query/cursor.rs
crates/scim/src/query/mod.rs
crates/scim/src/request.rs
crates/scim/src/users/get.rs
crates/scim/src/users/mod.rs
crates/scim/src/users/patch.rs
crates/scim/src/users/set.rs
crates/smtp/src/queue/tenant.rs
crates/spam-filter/src/analysis/ai/context.rs
crates/spam-filter/src/analysis/ai/facts.rs
crates/spam-filter/src/analysis/ai/gate.rs
crates/spam-filter/src/analysis/ai/mod.rs
crates/spam-filter/src/analysis/ai/verdict.rs
crates/store/src/backend/composite/mirrored_blob/health.rs
crates/store/src/backend/composite/mirrored_blob/mod.rs
crates/store/src/backend/composite/mirrored_blob/repair.rs
crates/store/src/backend/composite/mod.rs
crates/store/src/backend/composite/read_replica.rs
crates/store/src/backend/composite/sharded_blob.rs
crates/store/src/backend/composite/sharded_lookup.rs
```

The `scim` and `scim-proto` crates are entirely SEL. Their crate roots
(`crates/scim/src/lib.rs`, `crates/scim-proto/src/lib.rs`) were **not deleted** but replaced by
an empty AGPL stub (what `ossify.py` does), so the workspace members and the `http`/`main`
dependency lines stay untouched. Both crates now compile to nothing.

## Manifest and build-config edits

- `enterprise = [...]` removed from the `[features]` table of all 25 crates that defined it
  (`common coordinator dav-proto dav directory email exchange groupware http-proto http imap
  jmap-proto jmap main managesieve pop3 registry scim services smtp spam-filter store telemetry
  trc utils`).
- `crates/main/Cargo.toml`: `default = ["rocks", "enterprise", "keep", "exchange"]` became
  `default = ["rocks", "keep", "exchange"]`. All other default features (RocksDB, Keep,
  Exchange) are unchanged. The two commented-out `#default = ...` lines were left as comments.
- `crates/spam-filter/Cargo.toml`: removed the optional `serde_json` dependency; it was enabled
  only by `enterprise` (`dep:serde_json`) and used only by the deleted SEL AI files.
  (serde_json stays in the build through other crates; `Cargo.lock` loses one line, the
  `serde_json` entry in spam-filter's dependency list.)
- `Dockerfile`, `Dockerfile.build`, `.github/workflows/ci.yml`, `.github/workflows/ci-macos.yml`:
  dropped `enterprise` from the `--features "..."` lists (7 lines); otherwise those builds would
  fail on an unknown feature.

## Why the surviving `cfg(feature = "enterprise")` code was kept

The 203 surviving sites are in dual-licensed files and sit outside any SEL snippet, so they are
AGPL-available code, not SEL-only code. With the feature gone, positive-gated items can never be
compiled (dead code) and the `not(enterprise)` branches (the open-source behaviour) are always
compiled. Deleting them would only grow the diff and the rebase conflict surface. Rust's
`unexpected_cfgs` lint now warns about the unknown feature name; those warnings are expected.

## Behaviour changes (AGPL build vs. the earlier default build)

Everything below was SEL-only, so it is gone by design. Nothing AGPL-licensed was removed.

- No licence key handling, Enterprise dashboard, alerts, branding/logos, multi-tenancy
  (tenants, tenant quotas), SCIM v2 provisioning, AI/LLM spam classification and Sieve
  `llm_prompt`, telemetry/metrics history stored in the database, stored tracing, message
  delivery history, undelete/archived items, composite stores (read replicas, sharded and
  mirrored blob/lookup stores), and the other `enterprise`-gated features.
- **Data compatibility:** the database schema version carries an "OSS" flag when built without
  `enterprise` (`DATABASE_SCHEMA_VERSION_BASE | DATABASE_SCHEMA_OSS_FLAG` in
  `crates/common/src/lib.rs`), and `verify_schema_version` refuses data written by the other
  edition. Any data directory created by the earlier default (enterprise) build cannot be opened
  by this build; start from a fresh data store.

## Clustering and distributed deployment: what stays, what went

Verified by reading the code after the strip. Everything below marked "AGPL" is in
dual-licensed files outside SEL snippets and is compiled into the new binary.

**Kept (AGPL):**

| Capability | Where |
|---|---|
| Node identity (configured or auto-acquired node id, Snowflake ids per node) | `crates/store/src/build/cluster.rs` (`acquire_node_id`), `crates/common/src/config/inner.rs`, `crates/common/src/config/network.rs` (`node_id`) |
| Node roles / task placement (store and account maintenance, push, search indexing, spam training, metrics, outbound MTA, task queue, task scheduler) | `ClusterRoles`, `ClusterTaskGroup` in `crates/common/src/config/network.rs`; `is_enabled` in `crates/services/src/task_manager/manager.rs` |
| Per-node listener selection | `ClusterListenerGroup` in `crates/common/src/config/server/listener.rs` |
| Pub/sub between nodes (cache invalidation, registry changes, push/state events) | `crates/coordinator` with backends `redis` (incl. Redis Cluster), `nats`, `kafka`, `zenoh`, `keep`; `cluster_broadcast` + `crates/services/src/broadcast/` |
| Distributed locks (queue/task leasing) | `try_lock`/`remove_lock` in `crates/store/src/dispatch/lookup.rs` over Redis/Keep/local in-memory stores |
| Shared storage backends | `crates/store/src/backend/`: PostgreSQL, MySQL, SQLite, FoundationDB, RocksDB, S3, Azure, filesystem, Redis, Keep, Elasticsearch, Meilisearch (each behind its own AGPL Cargo feature; default build has `rocks` + `keep`) |
| Distributed SMTP queue and task manager | `crates/smtp/src/queue/`, `crates/services/src/task_manager/` (all non-tenant paths) |

**Removed (SEL-only), relevant to clustering:**

- Composite stores: **SQL read replicas**, **sharded blob store**, **mirrored blob store** (with
  periodic mirror repair task), **sharded in-memory/lookup store**
  (`crates/store/src/backend/composite/**`, plus SEL snippets in `store/src/build/*` and
  `store/src/dispatch/*`). A single Redis/PostgreSQL/S3/FoundationDB etc. instance shared by all
  nodes still works; splitting one logical store across several backends does not.
- Coordinator from a sharded Redis in-memory store (`coordinator/src/bootstrap.rs` snippet);
  follows from the sharded store above. A plain Redis in-memory store or a NATS/Kafka/Zenoh
  coordinator still works.
- **LDAP failover servers** (multiple LDAP hosts) were SEL-gated; a single LDAP server remains.
- Cluster-wide stored metrics history and stored tracing (dashboard data, `MetricsStore`,
  `TracingStore`), metric alerts, and the queue-size / index-pending gauges the scheduler
  computed for the Enterprise dashboard. Prometheus/OpenTelemetry export stays.
- Tenant-related broadcast events (`CacheInvalidation::Tenant`, `TenantLogo`) and tenant
  maintenance tasks, which only exist with multi-tenancy.

Conclusion: core multi-node operation (shared stores, node ids, roles, pub/sub, locks,
distributed queue and tasks) is AGPL and kept. The lost clustering capabilities are store
**composition** (read replicas, sharding, mirroring), LDAP failover and cluster-wide stored
metrics/tracing.

## Build and verification (2 Dec 2026, when the tree lived at `upstream/stalwart`)

- `cargo build --release -p stalwart`, `CARGO_PROFILE_RELEASE_DEBUG=0 CARGO_INCREMENTAL=0`,
  target `build/target-stalwart`: success with **no code changes beyond the strip**,
  15 min 38 s, 216 warnings (mostly expected `unexpected_cfgs` for the removed feature), 0 errors.
- Binary `build/target-stalwart/release/stalwart`: 95,248,448 bytes (default enterprise build was
  99,182,512 bytes). `--version` prints `1.2.2`; `--help` works.
- `cargo tree -p stalwart -e features`: no `enterprise` anywhere; root features are
  `default = exchange, keep, rocks`.
- `strings` on the binary: no Enterprise-licence, Anthropic/Gemini endpoint or SCIM URN strings.
- `cargo test --release -p smtp-proto -p imap_proto -p jmap_proto -p calcard`: builds, but the
  v1.2.2 source mirror ships **no tests at all** (0 `#[test]` in the tree), so 0 passed / 0 failed.
- `tests/license-check.sh`: passes. Negative control: the same patterns find 2,263 SEL-only SPDX
  lines and 45 `enterprise` feature lines at the untouched `v1.2.2` commit.

## Re-applying for a new upstream release

The strip is automated by `tools/strip-stalwart-enterprise.sh <ref>`, which `tools/port-upstream.sh`
calls for both refs of a Stalwart port (see `UPSTREAM.md`). It works in a git worktree of the
local mirror and:

1. runs upstream's `resources/scripts/ossify.py crates` (the version shipped with that ref);
2. removes any other file whose first SPDX identifier is SEL-only (any file type);
3. cuts SEL-only `SPDX-SnippetBegin`..`SnippetEnd` blocks that ossify.py does not handle (non-Rust
   files with `#` or `//` line comments: TOML, YAML, shell, Dockerfiles, JS/TS; Rust files outside
   `crates/`); a snippet in a file without such comments (JSON, HTML, ...) stops the script;
4. removes `LICENSES/<SEL id>.txt`, the enterprise-only `resources/schema/schema.json.*` and
   upstream's `install.sh`;
5. removes `enterprise = [...]` from every `Cargo.toml`, drops `"enterprise"` / `"x/enterprise"`
   from other feature lists (e.g. `default`), and removes optional dependencies that only
   `enterprise` enabled;
6. drops `enterprise` from `--features "..."` lists in Dockerfiles and CI workflows;
7. resolves the now always-false `cfg(feature = "enterprise")` conditionals with
   `tools/remove-dead-enterprise-cfg.py` (unknown patterns stop the script);
7b. relabels every dual `AGPL-3.0-only OR <SEL id>` expression to `AGPL-3.0-only`
   (`tools/relabel-agpl-only.py`);
8. refreshes `Cargo.lock` with `cargo metadata`;
9. runs the SEL gate `tools/check-stripped-tree.py` (no SEL-only identifier or snippet, no
   enterprise cfg, Cargo feature, `--features` entry or licence file, in any file type) and
   `tests/license-check.sh`; only if both pass is the result committed on mirror branch
   `xploresuite-stripped/<ref>-k<key>`, where `<key>` hashes the strip scripts (including
   `tools/relabel-agpl-only.py`), ossify.py and the upstream commit (also recorded as a `Strip-Key:` trailer). An existing branch is reused only
   when parent and key match, and is gated again.

Check the upstream changelog for new SEL features anyway: a new SEL-only file or snippet is
removed automatically, but new dual-licensed code that only makes sense with Enterprise is not.
