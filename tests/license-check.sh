#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# XploreSuite licence gate (fails closed).
#
# XploreSuite contains no proprietary code. Stalwart and Stalwart WebUI are used under
# AGPL-3.0-only, so no Stalwart Enterprise (SEL-only licensed) code may exist anywhere: not in
# the working tree, not in any commit, not in any build output or runtime directory.
# Upstream offers that code under "AGPL-3.0-only OR <SEL identifier>"; XploreSuite elects and
# distributes it under AGPL-3.0-only only, and since 2026-12-03 the strip scripts relabel every
# dual expression to AGPL-3.0-only (tools/relabel-agpl-only.py). So the SEL identifier may not
# appear in our tracked files at all (strict rule, check (a) below), except in the one election
# sentence of server/MODIFICATIONS.md and web/admin/MODIFICATIONS.md (vendor/stalwart/ and
# vendor/webui/ before the unified layout).
# In this file the SEL identifier is always assembled at run time ("LicenseRef" + "-SEL"), so the
# gate never flags itself; never write it literally anywhere else in the repo.
#
# Exit status: 0 passed, 1 a check found something, 2 the check itself could not run (any failing
# git/unzip/decompressor/read, a grep error, an unparsable record). Never "pass" on an error.
#
# Checks:
#   (a) the SEL identifier anywhere in file content, case-insensitive and in any form: SPDX
#       headers in any comment style or spacing, SPDX snippet blocks, minified one-line JS,
#       JSON/YAML/TOML licence values, prose.
#       STRICT rule (working tree, and every commit from STRICT_FROM on, see --history below):
#       every occurrence fails, dual expressions included, and the allowlist does not apply;
#       the only exception is the exact election sentence (ELECTION below) in
#       server/MODIFICATIONS.md and web/admin/MODIFICATIONS.md (vendor/{stalwart,webui}/ in
#       commits before the unified layout).
#       DUAL rule (older commits, <dir> mode for upstream snapshots, --artifacts): an occurrence
#       inside a dual AGPL expression ("AGPL-3.0[-only|-or-later] OR <id>", or the reverse
#       order) is allowed, and the allowlist applies (not in --artifacts),
#   (b) a Cargo.toml that defines or enables an `enterprise` feature (TOML comments ignored),
#   (c) an SEL licence file (file name starting with the SEL identifier, e.g. LICENSES/<id>.txt),
#   (d) a git submodule (.gitmodules or a gitlink): upstream code comes as plain-file snapshots,
#   (e) a Stalwart WebUI SEL-only module file (*.sel.ts, *.sel.tsx, *.sel.js, ...),
#   (f) the prebuilt upstream WebUI download (github.com/stalwartlabs/webui/releases), which
#       contains SEL code: in working-tree, <dir> and --history mode in upstream code (server/, office/, web/, data/;
#       vendor/ in older commits) other than
#       *.md; in --artifacts mode anywhere,
#   (g) the SEL licence text: six distinctive phrases of the SEL agreement (v1 and v2) and of
#       upstream's SEL-only file header, case-insensitive, any whitespace within one line (the
#       @phr list in the classifier below: the licence title with a version or the word
#       agreement, the SEL short name with a version number, the enterprise edition product name,
#       the key validation clause, the "proprietary to Licensor" clause, the "NOT open source"
#       header line),
#   (h) fingerprints of the removed WebUI enterprise modules (dashboard, live metrics, live
#       tracing) that survive minification: i18n keys and object names that occur in upstream
#       v2.1.2's SEL files and nowhere in the stripped AGPL tree (FINGERPRINTS below),
#   (x) an archive or compressed file that cannot be inspected (unknown format, ZIP64, missing
#       decompressor, nesting deeper than 3).
# Content checks run on every file as raw bytes (binaries included) and, decompressed, on every
# zip/gzip/zstd/xz/bzip2 file, blob and zip member (found by magic number; brotli by the .br
# extension), zips nested up to 3 deep. Matching is line-based. --history reads every unique blob
# of every commit once.
#
# Allowlist (ALLOW below): exact path + Perl regex pairs. Before content checks (a), (f), (g)
# and (h) run on a file whose path is listed, every span matching that path's regexes is cut out
# of the line; whatever is left is still checked, so a new mention in the same file still fails.
# Entries exist only for upstream's dual-licensing statement in its READMEs, upstream's own AGPL
# strip script (ossify.py), and our own tooling and docs that explain the removal. In <dir> mode
# (an upstream snapshot) an entry for server/<rest>, web/admin/<rest>, web/<rest> or office/<rest>
# also applies to <rest>; in --history mode it also applies to the pre-unification vendor/ path. The allowlist
# is never applied in --artifacts mode. Nothing else is ignored.
# One exception reaches into archives: a README.md at the top of a tar or zip member tree
# (README.md or <one folder>/README.md, e.g. the release tarball's) gets README.md's entries, in
# every mode but --history, only when its bytes are identical to README.md of the commit being
# checked (HEAD of the checked git tree; in --artifacts mode HEAD of this checkout). Any other
# archive member, and a README.md that differs by one byte, is held to the full rules.
# Tar archives (inside gzip/zstd/xz/bzip2/brotli) are scanned member by member (<archive>!<member>);
# a stream that is not a well-formed tar is scanned whole as before.
#
# History and the strict rule: commits before the AGPL-only relabel legitimately hold upstream's
# dual headers (main 3bae01e has about 2,560 of them) and our older docs quote the identifier, and
# history is never rewritten. So --history applies the strict rule of check (a) to STRICT_FROM (the
# commit that relabelled vendor/ to AGPL-3.0-only) and to every commit that descends from it, and
# the dual rule to all other commits. All other checks are the same for every commit. STRICT_FROM
# must exist in the repository (--history fails otherwise).
#
# Known pre-existing history (KNOWN_HISTORY below): the two first commits contain the prebuilt
# WebUI URL in server/crates/common/src/manager/defaults.rs (upstream's default admin
# app); the egress-rewire and hardening commits (cut before the branding branch removed it) hold
# that URL, the enterprise admin schema and some literal SEL identifiers in our own tooling.
# Those exact commit+check+path hits print WARN instead of failing; anything else fails.
#
# --artifacts scans build outputs and runtime data:
#   bin/**; build/web/** (every zip member's name and content, nested archives included);
#   build/target*/[<triple>/]{release,debug}/<file> (final binaries only, not deps/, build/,
#   incremental/, .fingerprint/, examples/, *.d, *.rlib, *.rmeta); every other file under build/
#   except node_modules/, target/, .git/ and build/license-check/ (this script's scratch dir);
#   top-level build/ subdirectories that are source trees (.git, package.json or Cargo.toml at
#   their top) are checked like <dir> mode instead, except worktrees of this repository
#   (commits, covered by --history); check and build logs (build/logs/,
#   build/test-logs/, build/*/logs/, build/*/test-logs/) and build/port-tool-test/ (synthetic
#   copies of this source tree) are skipped; run/** except run/credentials.env (secrets,
#   never read). Zips embedded in binaries (e.g. the admin UI inside the Stalwart binary) are
#   carved out and scanned. Compressed RocksDB blocks are not decoded (best effort for run/).
#   quarantine/ is never scanned (it holds the quarantined upstream WebUI download on purpose)
#   and must stay git-ignored; that is verified. Artifact hits print only the marker found, never
#   the bytes around it (run/ may hold mail and secrets).
#
# Usage:
#   tests/license-check.sh                   working tree (tracked + untracked, non-ignored);
#                                            strict rule for check (a)
#   tests/license-check.sh <dir>             only <dir>: a git work tree (at its top level) ->
#                                            its tracked + untracked files; otherwise every
#                                            file except node_modules/ and .git/; dual rule
#                                            (an upstream snapshot, e.g. a stripped worktree)
#   tests/license-check.sh --history         every commit reachable from any ref or reflog;
#                                            strict rule from STRICT_FROM on
#   tests/license-check.sh --history --ref <ref>   only commits reachable from <ref>; strict:
#                                            KNOWN_HISTORY is not applied, any hit fails;
#                                            strict rule from STRICT_FROM on
#   tests/license-check.sh --artifacts       bin/, build/, run/ (see above)
#   tests/license-check.sh --artifacts <dir> every file in <dir>, as artifacts (no allowlist)
set -Eeuo pipefail
trap 'echo "license-check: ERROR: command failed (exit $?) at line $LINENO; treating as FAIL" >&2; exit 2' ERR

ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"
SCR="$ROOT/build/license-check"     # scratch (git-ignored); files are overwritten, never deleted
mkdir -p "$SCR"
GREP=/usr/bin/grep; [ -x "$GREP" ] || GREP=/bin/grep; [ -x "$GREP" ] || GREP=grep
export LC_ALL=C

die() { echo "license-check: ERROR: $*" >&2; exit 2; }

# One run at a time per scratch dir: flock on fd 9, held until this shell exits (also on kill).
exec 9>>"$SCR/lock"
if ! perl -e 'use Fcntl ":flock"; open(my $f, ">>&=", 9) or exit 2; flock($f, LOCK_EX | LOCK_NB) or exit 1'; then
    echo "note: another license-check run is using $SCR; waiting for it to finish" >&2
    perl -e 'use Fcntl ":flock"; open(my $f, ">>&=", 9) or exit 2; flock($f, LOCK_EX) or exit 2' \
        || die "cannot lock $SCR/lock"
fi

# ---- markers, assembled so this file never contains them literally ---------------------------
ID="LicenseRef""-SEL"
ID_ERE="licenseref""-sel"
URL="github.com/stalwartlabs/""webui/releases"
# The one sentence that may name the identifier (server/ and web/admin/MODIFICATIONS.md; vendor/{stalwart,webui}/ before).
ELECTION="Upstream offers this code under AGPL-3.0-only OR $ID; XploreSuite elects and distributes it under AGPL-3.0-only."
# First commit held to the strict rule in --history: vendor(stalwart,webui): apply AGPL-only relabel.
STRICT_FROM=65da46586b92a193b153b4ed7078b7763000d826
# Fingerprints of the removed WebUI enterprise modules (upstream v2.1.2 src/features/dashboard/**,
# src/features/tracing/**): absent from the stripped AGPL tree, present in upstream's SEL files.
FINGERPRINTS="x:""Trace
tracing.""liveTitle
tracing.""startTracing
dashboard.""liveMetricsRejected
dashboard.""period
higherIs""Better"
# Pre-filter words (fixed strings, case-insensitive): every content marker contains one of them;
# the classifier then decides.
WORDS="$ID
enterprise
sel""v
validation
proprietary
open source
$URL
$FINGERPRINTS"
# `enterprise` Cargo feature defined (`enterprise = [...]`) or enabled (`"enterprise"`, `"crate/enterprise"`).
ENT_RE='(^[[:space:]]*"?enterprise"?[[:space:]]*=)|("([A-Za-z0-9_-]+\??/)?enterprise")'
ENT_PL='(^\s*"?enterprise"?\s*=)|("([A-Za-z0-9_-]+\??/)?enterprise")'
NAME_SEL_LICENCE="(^|/)$ID_ERE[^/]*\$"
NAME_SEL_MODULE='\.sel\.(ts|tsx|js|jsx|mjs|cjs)$'

# ---- allowlist: exact path + Perl regex (case-sensitive); @ID@ = the SEL identifier ----------
ALLOW=""
allow() { ALLOW+="$1"$'\t'"$2"$'\n'; }
# Upstream's dual-licensing statement (AGPL option used) and its link to the removed licence file.
allow web/admin/README.md              'Stalwart Enterprise Licen[s]e v1 \(SEL[v]1\)'
allow web/admin/README.md              '\(\./LICENSES/@ID@\.txt\)'
allow server/README.md           'Stalwart Enterprise Licen[s]e v2 \(SEL[v]2\)'
allow server/README.md           '\(\./LICENSES/@ID@\.txt\)'
# Upstream's own AGPL script that removes SEL code matches the SEL header as a quoted string.
allow server/resources/scripts/ossify.py '"SPDX-License-Identifier: @ID@"'
allow server/resources/scripts/ossify.py "'SPDX-License-Identifier: @ID@'"
# Our own docs and tools that explain or perform the removal: the identifier quoted as code,
# "(<id> only)", the licence file name, and the identifier inside a regex literal.
for p in docs/stalwart-enterprise-removal.md docs/webui-enterprise-removal.md UPSTREAM.md \
         tools/strip-stalwart-enterprise.sh tools/strip-webui-enterprise.sh \
         tests/license-check.sh tests/README.md; do
    allow "$p" '`[^`]*@ID@[^`]*`'
    allow "$p" '\(@ID@ only\)'
    allow "$p" '(?:LICENSES/)?@ID@(?:\\)?\.txt'
    allow "$p" 'SPDX-License-Identifier:(?:\[\[:space:\]\]\*|\\s\*)@ID@'
done
# README's "Built on" section names the licence Stalwart is also offered under, to say we don't use it.
allow README.md                         'Stalwart Enterprise License \(SEL\)'
allow docs/stalwart-enterprise-removal.md '"is NOT open source soft[w]are"'
# The WebUI removal doc and the Stalwart strip tool name the removed enterprise object type.
allow docs/webui-enterprise-removal.md    '`x:Tra[c]e`'
allow tools/strip-stalwart-enterprise.sh  'x:Tra[c]e(?=, x:Metric\))'
# Older committed versions of this gate (history only): "must start with <id> and end" and
# the example expression "X OR <id>".
allow tests/license-check.sh 'must start with @ID@ and end'
allow tests/license-check.sh '"X OR @ID@"'

# ---- known pre-existing history: <full commit sha> <check> <path> -> WARN, not FAIL ----------
# The egress-rewire and hardening branches were cut from c263f30 before the branding branch
# removed upstream's WebUI download URL (defaults.rs, check f) and the enterprise admin schema
# (resources/schema/schema.json.gz, check h), so every commit of theirs still holds them; the
# hardening branch's own SEL tooling and MODIFICATIONS.md wrote the SEL identifier literally
# (check a; fixed on the integration branch). Merged into `integration` on 2026-12-03. History is
# never rewritten, so these exact commit + check + path hits are listed here.
KNOWN_HISTORY="058565f3b4db88179d2b706ebb5517c22af18539 a tools/strip-stalwart-enterprise.sh
0c3358e724be2fdc5c09afc660d93d5f7e0b9964 a tools/strip-stalwart-enterprise.sh
0c3358e724be2fdc5c09afc660d93d5f7e0b9964 f vendor/stalwart/crates/common/src/manager/defaults.rs
0c3358e724be2fdc5c09afc660d93d5f7e0b9964 h vendor/stalwart/resources/schema/schema.json.gz
0d0abc00fe6aedf77915441ed76ac6d497e9f7ae a tests/deps-license-check.py
0d0abc00fe6aedf77915441ed76ac6d497e9f7ae a tools/check-stripped-tree.py
0d0abc00fe6aedf77915441ed76ac6d497e9f7ae a tools/strip-stalwart-enterprise.sh
0d0abc00fe6aedf77915441ed76ac6d497e9f7ae a vendor/stalwart/MODIFICATIONS.md
0d0abc00fe6aedf77915441ed76ac6d497e9f7ae a vendor/stalwart/README.md
0d0abc00fe6aedf77915441ed76ac6d497e9f7ae f vendor/stalwart/crates/common/src/manager/defaults.rs
0d0abc00fe6aedf77915441ed76ac6d497e9f7ae h vendor/stalwart/resources/schema/schema.json.gz
10896529c5c7fd5411127bb2b20356482fefbfae a tests/deps-license-check.py
10896529c5c7fd5411127bb2b20356482fefbfae a tools/check-stripped-tree.py
10896529c5c7fd5411127bb2b20356482fefbfae a tools/strip-stalwart-enterprise.sh
10896529c5c7fd5411127bb2b20356482fefbfae f vendor/stalwart/crates/common/src/manager/defaults.rs
10896529c5c7fd5411127bb2b20356482fefbfae h vendor/stalwart/resources/schema/schema.json.gz
10d116f02bff9759f17be5e5175654fd2dc8d73a a tools/strip-stalwart-enterprise.sh
10d116f02bff9759f17be5e5175654fd2dc8d73a f vendor/stalwart/crates/common/src/manager/defaults.rs
120e11de52bc1caebe97b512e48f70db12f1aafe a tools/strip-stalwart-enterprise.sh
120e11de52bc1caebe97b512e48f70db12f1aafe f vendor/stalwart/crates/common/src/manager/defaults.rs
120e11de52bc1caebe97b512e48f70db12f1aafe h vendor/stalwart/resources/schema/schema.json.gz
15fbfcd4292640fe8ed960ead7040cc2374f04e3 a tools/strip-stalwart-enterprise.sh
15fbfcd4292640fe8ed960ead7040cc2374f04e3 f vendor/stalwart/crates/common/src/manager/defaults.rs
15fbfcd4292640fe8ed960ead7040cc2374f04e3 h vendor/stalwart/resources/schema/schema.json.gz
194497dd855f068cc126ce6a76457daf857580cd a tools/strip-stalwart-enterprise.sh
194497dd855f068cc126ce6a76457daf857580cd f vendor/stalwart/crates/common/src/manager/defaults.rs
194497dd855f068cc126ce6a76457daf857580cd h vendor/stalwart/resources/schema/schema.json.gz
1a3b5345ad86c2952edf3b6df0fc749949d0176b a tests/deps-license-check.py
1a3b5345ad86c2952edf3b6df0fc749949d0176b a tools/check-stripped-tree.py
1a3b5345ad86c2952edf3b6df0fc749949d0176b a tools/strip-stalwart-enterprise.sh
1a3b5345ad86c2952edf3b6df0fc749949d0176b a vendor/stalwart/MODIFICATIONS.md
1a3b5345ad86c2952edf3b6df0fc749949d0176b a vendor/stalwart/README.md
1b3c9e6ca10af2352812aa4909189e30e0a57eaf a tools/strip-stalwart-enterprise.sh
1b3c9e6ca10af2352812aa4909189e30e0a57eaf f vendor/stalwart/crates/common/src/manager/defaults.rs
1b3c9e6ca10af2352812aa4909189e30e0a57eaf h vendor/stalwart/resources/schema/schema.json.gz
1ff619760fd0081056167107ab93fa2fd4146cf1 a tests/deps-license-check.py
1ff619760fd0081056167107ab93fa2fd4146cf1 a tools/check-stripped-tree.py
1ff619760fd0081056167107ab93fa2fd4146cf1 a tools/strip-stalwart-enterprise.sh
1ff619760fd0081056167107ab93fa2fd4146cf1 f vendor/stalwart/crates/common/src/manager/defaults.rs
1ff619760fd0081056167107ab93fa2fd4146cf1 h vendor/stalwart/resources/schema/schema.json.gz
269e9216a814850876b5bfd78c921457e7c1660c a tests/deps-license-check.py
269e9216a814850876b5bfd78c921457e7c1660c a tools/check-stripped-tree.py
269e9216a814850876b5bfd78c921457e7c1660c a tools/strip-stalwart-enterprise.sh
269e9216a814850876b5bfd78c921457e7c1660c f vendor/stalwart/crates/common/src/manager/defaults.rs
269e9216a814850876b5bfd78c921457e7c1660c h vendor/stalwart/resources/schema/schema.json.gz
333c552c347052165d8d7ffb3ca40f7c3c80584f a tools/strip-stalwart-enterprise.sh
380b251440f599ba686d9f696e6201e789f1451b a tools/strip-stalwart-enterprise.sh
4942bc38e8269f6551a67205b036f06ba171afeb a tools/check-stripped-tree.py
4942bc38e8269f6551a67205b036f06ba171afeb a tools/strip-stalwart-enterprise.sh
4942bc38e8269f6551a67205b036f06ba171afeb f vendor/stalwart/crates/common/src/manager/defaults.rs
4942bc38e8269f6551a67205b036f06ba171afeb h vendor/stalwart/resources/schema/schema.json.gz
4b1a3da58c545be0e92350da1f512bc66cd83682 a tools/strip-stalwart-enterprise.sh
4b1a3da58c545be0e92350da1f512bc66cd83682 f vendor/stalwart/crates/common/src/manager/defaults.rs
6672be3c299108de95e66c33410abddd784f0f5e a tests/deps-license-check.py
6672be3c299108de95e66c33410abddd784f0f5e a tools/check-stripped-tree.py
6672be3c299108de95e66c33410abddd784f0f5e a tools/strip-stalwart-enterprise.sh
6672be3c299108de95e66c33410abddd784f0f5e f vendor/stalwart/crates/common/src/manager/defaults.rs
6672be3c299108de95e66c33410abddd784f0f5e h vendor/stalwart/resources/schema/schema.json.gz
6bf1c4303d36d38e56ebfdebc163d3200f7081c0 a tests/deps-license-check.py
6bf1c4303d36d38e56ebfdebc163d3200f7081c0 a tools/check-stripped-tree.py
6bf1c4303d36d38e56ebfdebc163d3200f7081c0 a tools/strip-stalwart-enterprise.sh
6bf1c4303d36d38e56ebfdebc163d3200f7081c0 f vendor/stalwart/crates/common/src/manager/defaults.rs
6bf1c4303d36d38e56ebfdebc163d3200f7081c0 h vendor/stalwart/resources/schema/schema.json.gz
7636ff51dacc7661d3d6e6aecbf5c34f80f4f5f6 a tools/strip-stalwart-enterprise.sh
7636ff51dacc7661d3d6e6aecbf5c34f80f4f5f6 f vendor/stalwart/crates/common/src/manager/defaults.rs
7636ff51dacc7661d3d6e6aecbf5c34f80f4f5f6 h vendor/stalwart/resources/schema/schema.json.gz
7e2f06854c7dd9e8917eab6083ca46233d6e95ee a tools/strip-stalwart-enterprise.sh
7e2f06854c7dd9e8917eab6083ca46233d6e95ee f vendor/stalwart/crates/common/src/manager/defaults.rs
7e2f06854c7dd9e8917eab6083ca46233d6e95ee h vendor/stalwart/resources/schema/schema.json.gz
9c8218ab3e92ebfd782e7b0d72c6859d4d6ac761 a tools/check-stripped-tree.py
9c8218ab3e92ebfd782e7b0d72c6859d4d6ac761 a tools/strip-stalwart-enterprise.sh
9c8218ab3e92ebfd782e7b0d72c6859d4d6ac761 f vendor/stalwart/crates/common/src/manager/defaults.rs
9c8218ab3e92ebfd782e7b0d72c6859d4d6ac761 h vendor/stalwart/resources/schema/schema.json.gz
a3d93c9f82d7344ecdad49742d3a5cfa1edf8f21 a tools/strip-stalwart-enterprise.sh
a3d93c9f82d7344ecdad49742d3a5cfa1edf8f21 f vendor/stalwart/crates/common/src/manager/defaults.rs
a3d93c9f82d7344ecdad49742d3a5cfa1edf8f21 h vendor/stalwart/resources/schema/schema.json.gz
b3caac3778ff10927faa4f56a32d90f731acc0a6 a tools/strip-stalwart-enterprise.sh
b3caac3778ff10927faa4f56a32d90f731acc0a6 f vendor/stalwart/crates/common/src/manager/defaults.rs
b3caac3778ff10927faa4f56a32d90f731acc0a6 h vendor/stalwart/resources/schema/schema.json.gz
b72ade963909e3ac995b1951aabd864e4a508b87 a tests/deps-license-check.py
b72ade963909e3ac995b1951aabd864e4a508b87 a tools/check-stripped-tree.py
b72ade963909e3ac995b1951aabd864e4a508b87 a tools/strip-stalwart-enterprise.sh
b72ade963909e3ac995b1951aabd864e4a508b87 f vendor/stalwart/crates/common/src/manager/defaults.rs
b72ade963909e3ac995b1951aabd864e4a508b87 h vendor/stalwart/resources/schema/schema.json.gz
c263f3022224aa516c177afbdb265c594d5b901e a tools/strip-stalwart-enterprise.sh
c263f3022224aa516c177afbdb265c594d5b901e f vendor/stalwart/crates/common/src/manager/defaults.rs
c263f3022224aa516c177afbdb265c594d5b901e h vendor/stalwart/resources/schema/schema.json.gz
cdb472a99289e293890820b56fd52536667af1f4 a tools/strip-stalwart-enterprise.sh
cdb472a99289e293890820b56fd52536667af1f4 f vendor/stalwart/crates/common/src/manager/defaults.rs
cdb472a99289e293890820b56fd52536667af1f4 h vendor/stalwart/resources/schema/schema.json.gz
cead0be20366d0d85450236ec26c1ac093ff4809 a tests/deps-license-check.py
cead0be20366d0d85450236ec26c1ac093ff4809 a tools/check-stripped-tree.py
cead0be20366d0d85450236ec26c1ac093ff4809 a tools/strip-stalwart-enterprise.sh
cead0be20366d0d85450236ec26c1ac093ff4809 f vendor/stalwart/crates/common/src/manager/defaults.rs
cead0be20366d0d85450236ec26c1ac093ff4809 h vendor/stalwart/resources/schema/schema.json.gz
d6def7806e4cef8b871a16561fa605c672e92eb1 a tools/strip-stalwart-enterprise.sh
d6def7806e4cef8b871a16561fa605c672e92eb1 f vendor/stalwart/crates/common/src/manager/defaults.rs
d6def7806e4cef8b871a16561fa605c672e92eb1 h vendor/stalwart/resources/schema/schema.json.gz
e468e40545d49e0650fe66123b96f728202b2417 a tools/strip-stalwart-enterprise.sh
e468e40545d49e0650fe66123b96f728202b2417 f vendor/stalwart/crates/common/src/manager/defaults.rs
e468e40545d49e0650fe66123b96f728202b2417 h vendor/stalwart/resources/schema/schema.json.gz
e6eee52328549b3a6964587db41971dd370b765c a tests/deps-license-check.py
e6eee52328549b3a6964587db41971dd370b765c a tools/check-stripped-tree.py
e6eee52328549b3a6964587db41971dd370b765c a tools/strip-stalwart-enterprise.sh
e6eee52328549b3a6964587db41971dd370b765c f vendor/stalwart/crates/common/src/manager/defaults.rs
e6eee52328549b3a6964587db41971dd370b765c h vendor/stalwart/resources/schema/schema.json.gz
efe2cf276ff9a5c729fbf6712a0a08806e711f28 a tools/strip-stalwart-enterprise.sh
efe2cf276ff9a5c729fbf6712a0a08806e711f28 f vendor/stalwart/crates/common/src/manager/defaults.rs
efe2cf276ff9a5c729fbf6712a0a08806e711f28 h vendor/stalwart/resources/schema/schema.json.gz
f1549e04a8daa6c373841ba5f9d70ecc36165502 a tests/deps-license-check.py
f1549e04a8daa6c373841ba5f9d70ecc36165502 a tools/check-stripped-tree.py
f1549e04a8daa6c373841ba5f9d70ecc36165502 a tools/strip-stalwart-enterprise.sh
f1549e04a8daa6c373841ba5f9d70ecc36165502 f vendor/stalwart/crates/common/src/manager/defaults.rs
f1549e04a8daa6c373841ba5f9d70ecc36165502 h vendor/stalwart/resources/schema/schema.json.gz
f71514ae9fdbe326664fcb51ee4f26fb27f65a0c a tests/deps-license-check.py
f71514ae9fdbe326664fcb51ee4f26fb27f65a0c a tools/check-stripped-tree.py
f71514ae9fdbe326664fcb51ee4f26fb27f65a0c a tools/strip-stalwart-enterprise.sh
f71514ae9fdbe326664fcb51ee4f26fb27f65a0c f vendor/stalwart/crates/common/src/manager/defaults.rs
f71514ae9fdbe326664fcb51ee4f26fb27f65a0c h vendor/stalwart/resources/schema/schema.json.gz
ff4289293dcccabf203415f37c3e0769fead04dd a tools/strip-stalwart-enterprise.sh
ff4289293dcccabf203415f37c3e0769fead04dd f vendor/stalwart/crates/common/src/manager/defaults.rs
ff4289293dcccabf203415f37c3e0769fead04dd h vendor/stalwart/resources/schema/schema.json.gz"

# ---- helpers ---------------------------------------------------------------------------------
fail=0
report() { # report <id> <ok-text> <fail-text> <hits>
    if [ -n "$4" ]; then
        echo "FAIL ($1): $3:"
        printf '%s\n' "$4" | awk 'NR<=50{print "  " $0} END{if (NR>50) print "  ... (" NR " lines)"}'
        fail=1
    else
        echo "ok   ($1): $2"
    fi
}
# grep where "no match" (1) is success and an error (>1) is fatal.
g() { local rc=0; "$GREP" "$@" || rc=$?; [ "$rc" -le 1 ] || die "grep failed (exit $rc): grep $*"; }
xg() { # xargs -0 grep over a NUL-separated file list on stdin; same exit-code rule per batch
    local rc=0
    xargs -0 sh -c '"$0" "$@"; rc=$?; if [ "$rc" -le 1 ]; then exit 0; fi; exit "$rc"' "$GREP" "$@" || rc=$?
    [ "$rc" -eq 0 ] || die "grep over file list failed (xargs exit $rc)"
}
gg() { local rc=0; git grep "$@" || rc=$?; [ "$rc" -le 1 ] || die "git grep failed (exit $rc): git grep $*"; }
hits() { g -E "^$1"$'\t' "$2" | cut -f2-; }       # hits <check> <file>
names() { tr '\0' '\n' < "$1" | g -i -E "$2"; }    # names <NUL list> <ERE>: matching paths

# ---- the scanner/classifier ------------------------------------------------------------------
# perl -e "$P" files <carve 0|1> <scratch>  NUL list of files on stdin (paths relative to cwd)
# perl -e "$P" stream <label>              one file's content on stdin
# perl -e "$P" zip <file> <label> <scratch> <depth>   every member of one zip
# perl -e "$P" batch <map> <scratch>       `git cat-file --batch` output on stdin (history)
# Output lines: <check>\t<message>; C\t<type>\t<label>\t<file> for containers to inspect;
# N\t<count> for files that vanished during the scan; ERR\t<message> on an internal error.
P='
use strict; use warnings;
my ($cmd, @args) = @ARGV;
my $mode = $ENV{LC_MODE}; my $id = $ENV{LC_ID}; my $url = $ENV{LC_URL};
my $election = $ENV{LC_ELECTION};
my %strict;                                 # history: commits held to the strict rule
if ($mode eq "history" && length($ENV{LC_STRICT} // "")) {
  open my $sf, "<", $ENV{LC_STRICT} or die "license-check: $ENV{LC_STRICT}: $!\n";
  while (<$sf>) { chomp; $strict{$_} = 1 if length; }
  close $sf;
}
my @fp = grep { length } split /\n/, $ENV{LC_FP};
my @words = map { lc } grep { length } split /\n/, $ENV{LC_WORDS};
my %allow;
my @readme_allow;                           # README.md entries: also for an identical README.md in an archive
for (split /\n/, $ENV{LC_ALLOW}) {
  next unless length; my ($p, $r) = split /\t/, $_, 2;
  next unless $p eq "README.md";
  my $q = quotemeta $id; $r =~ s/\@ID\@/$q/g; push @readme_allow, qr/$r/;
}
my $readme_ref;                             # README.md of the commit being checked (raw bytes)
if (length($ENV{LC_README} // "")) {
  open my $rf, "<:raw", $ENV{LC_README} or die "license-check: $ENV{LC_README}: $!\n";
  $readme_ref = do { local $/; <$rf> }; close $rf;
  $readme_ref = "" unless defined $readme_ref;
}
our $as_readme = 0;                         # set while scanning an archive member identical to it
if ($mode ne "artifacts") {
  for (split /\n/, $ENV{LC_ALLOW}) {
    next unless length; my ($p, $r) = split /\t/, $_, 2;
    my $q = quotemeta $id; $r =~ s/\@ID\@/$q/g; my $re = qr/$r/;
    push @{$allow{$p}}, $re;
    # upstream code lives under server/, web/admin/, web/, office/, data/<name>/ (vendor/<name>/
    # before the unified layout, still seen in --history): the same entry applies to the old path,
    # and in <dir> mode (a bare upstream snapshot) to <rest>
    my %old = ("server/" => "vendor/stalwart/", "web/admin/" => "vendor/webui/",
               "web/" => "vendor/bulwark/", "office/" => "vendor/ibis-office/");
    for my $pre (sort { length $b <=> length $a } keys %old) {
      if (index($p, $pre) == 0) {
        my $rest = substr($p, length $pre);
        push @{$allow{$old{$pre} . $rest}}, $re;
        push @{$allow{$rest}}, $re if $mode eq "dir";
        last;
      }
    }
  }
}
my @phr = (
  qr/stalwart\s+enterprise\s+licen[cs]e(?=\s*(?:agreement|v?\d|\(\s*sel))/i,
  qr/\bselv\d+\b/i,
  qr/stalwart\s+server\s+enterprise\s+edition/i,
  qr/licen[cs]e\s+key\s+validation\s+system/i,
  qr/remain\s+proprietary\s+to\s+licensor/i,
  qr/is\s+not\s+open\s+source\s+software/i,
);
my %seen;
sub clean { my $s = shift; $s =~ s/[^\x20-\x7e]/?/g; return $s; }
sub emit {
  my ($chk, $loc, $ln, $text, $s, $e) = @_;
  my $msg;
  if ($mode eq "artifacts") { $msg = "$loc (line $ln): " . clean(substr($text, $s, $e - $s)); }
  else { my $a = $s > 60 ? $s - 60 : 0; $msg = "$loc:$ln: " . clean(substr($text, $a, $e + 60 - $a)); }
  print "$chk\t$msg\n" unless $seen{"$chk\t$msg"}++;
}
sub classify_line {
  my ($loc, $ln, $text) = @_;
  my $path = $loc;
  $path =~ s/^[0-9a-f]{40}:// if $mode eq "history";
  my $strict = $mode eq "tree" || ($mode eq "history" && $strict{substr($loc, 0, 40)});
  if ($strict) {                            # (a) strict: any occurrence, no allowlist
    my $t = $text;
    $t =~ s/\Q$election\E/ /g if $path =~ m{\A(?:server|web/admin|vendor/(?:stalwart|webui))/MODIFICATIONS\.md\z};
    while ($t =~ /\Q$id\E/gi) { emit("a", $loc, $ln, $t, $-[0], $+[0]); }
  }
  if (my $res = $as_readme ? \@readme_allow : $allow{$path}) { $text =~ s/$_//g for @$res; }
  while (!$strict && $text =~ /\Q$id\E/gi) { # (a) dual rule: the identifier outside a dual AGPL expression
    my ($s, $e) = ($-[0], $+[0]);
    my $pre = substr($text, $s > 80 ? $s - 80 : 0, $s > 80 ? 80 : $s);
    my $post = substr($text, $e, 80); $post =~ s/^[\w.+-]*//;
    next if $pre =~ /agpl-3\.0(?:-only|-or-later|\+)?\s+or\s+\(?\s*\z/i
         || $post =~ /\A\s*\)?\s+or\s+\(?\s*agpl-3\.0/i;
    emit("a", $loc, $ln, $text, $s, $e);
  }
  for my $re (@phr) { while ($text =~ /$re/g) { emit("g", $loc, $ln, $text, $-[0], $+[0]); } }
  if ($mode eq "artifacts" || ($path =~ m{^(?:vendor|server|office|web|data)/} && $path !~ /\.md\z/i)) {
    while ($text =~ /\Q$url\E/gi) { emit("f", $loc, $ln, $text, $-[0], $+[0]); }
  }
  for my $f (@fp) { while ($text =~ /(?<![\w])\Q$f\E(?![\w])/g) { emit("h", $loc, $ln, $text, $-[0], $+[0]); } }
}
sub candidates { # lines of $d that contain a pre-filter word: list of [lineno, line]
  my ($d) = @_;
  my $l = lc $d; my $any = 0;
  for (@words) { if (index($l, $_) >= 0) { $any = 1; last } }
  return () unless $any;
  my ($ln, @c) = (0);
  for my $line (split /\n/, $d, -1) {
    $ln++; my $ll = lc $line;
    for (@words) { if (index($ll, $_) >= 0) { push @c, [$ln, $line]; last } }
  }
  return @c;
}
sub scan_content { my ($loc, $d) = @_; classify_line($loc, $_->[0], $_->[1]) for candidates($d); }
sub scan_member { # an archive member named $name: README.md at the top gets README.md entries only if identical
  my ($loc, $name, $d) = @_;
  local $as_readme = (defined $readme_ref && $name =~ m{\A(?:\./)?(?:[^/]+/)?README\.md\z} && $d eq $readme_ref) ? 1 : 0;
  scan_content($loc, $d);
}
sub tar_members { # [[name, content], ...] of a well-formed ustar/GNU/pax tar; undef if $d is not one
  my ($d) = @_;
  return undef unless length($d) >= 1024 && substr($d, 257, 5) eq "ustar";
  my ($pos, @m, $long, $pax) = (0);
  while (1) {
    return undef if $pos + 512 > length $d;  # no end-of-archive block: not a whole tar
    my $h = substr($d, $pos, 512);
    last if $h eq ("\0" x 512);
    (my $c = substr($h, 148, 8)) =~ s/[^0-7]//g;
    return undef unless length $c && oct($c) == unpack("%32C*", substr($h, 0, 148) . (" " x 8) . substr($h, 156));
    my $sf = substr($h, 124, 12); my $size = 0;
    if (ord($sf) & 0x80) { $size = $size * 256 + ord(substr($sf, $_, 1)) for 1 .. 11; }
    else { (my $o = $sf) =~ s/[^0-7]//g; $size = length $o ? oct $o : 0; }
    return undef if $pos + 512 + $size > length $d;
    my $type = substr($h, 156, 1);
    my $name = unpack "Z100", $h;
    my $prefix = substr($h, 257, 6) eq "ustar\0" ? unpack("Z155", substr($h, 345, 155)) : "";
    $name = "$prefix/$name" if length $prefix;
    my $body = substr($d, $pos + 512, $size);
    if ($type eq "L") { $long = unpack "Z*", $body; }
    elsif ($type eq "x") {
      my $o = 0;
      while ($o < length $body && substr($body, $o, 24) =~ /\A(\d+) /) {
        my $len = $1; last unless $len > 0;
        my $rec = substr($body, $o, $len); $o += $len;
        $pax = $1 if $rec =~ /\A\d+ path=(.*)\n\z/s;
      }
    }
    elsif ($type eq "g") { }
    else {
      push @m, [$pax // $long // $name, $body] if $type eq "0" || $type eq "\0" || $type eq "7";
      ($long, $pax) = (undef, undef);
    }
    $pos += 512 + (($size + 511) & ~511);
  }
  return \@m;
}
sub magic { # container type of content $d named $name: zip gz zst xz bz2 br, x7z, or ""
  my ($d, $name) = @_; my $h = substr($d, 0, 6);
  # Brotli has no magic number, so a .br stream can start with the gzip bytes 1f 8b by chance: the name
  # decides first. The third gzip byte is the method, always 08 (deflate).
  return "br"  if $name =~ /\.br\z/i;
  return "zip" if $h =~ /\APK\x03\x04/;   return "gz"  if $h =~ /\A\x1f\x8b\x08/;
  return "zst" if $h =~ /\A\x28\xb5\x2f\xfd/; return "xz" if $h =~ /\A\xfd7zXZ\x00/;
  return "bz2" if $h =~ /\ABZh[1-9]/;     return "x7z" if $h =~ /\A7z\xbc\xaf\x27\x1c/;
  return "";
}
if ($cmd eq "files") {
  my ($carve, $scr) = @args; my ($n, $gone) = (0, 0);
  local $/ = "\0";
  while (my $f = <STDIN>) {
    chomp $f;
    open my $fh, "<:raw", $f or do { if ($!{ENOENT}) { $gone++; next } die "license-check: cannot read $f: $!\n" };
    my $d = do { local $/; <$fh> }; close $fh; $d = "" unless defined $d;
    (my $loc = $f) =~ s{^\./}{};
    scan_content($loc, $d);
    my $t = magic($d, $f);
    if ($t eq "x7z") { print "x\t$loc (7z archive)\n"; next }
    if ($t ne "")    { print "C\t$t\t$loc\t$f\n"; next }
    next unless $carve;
    my $pos = -1;                           # zips embedded in binaries / data files
    while (($pos = index($d, "PK\x05\x06", $pos + 1)) >= 0) {
      next if $pos + 22 > length $d;
      my ($cd_n, $cd_size, $cd_off, $clen) = unpack "x10 v V V v", substr($d, $pos, 22);
      if ($cd_off == 0xffffffff || $cd_size == 0xffffffff) {   # ZIP64 only with its locator
        print "x\t$loc\@$pos (ZIP64)\n" if $pos >= 20 && substr($d, $pos - 20, 4) eq "PK\x06\x07";
        next;
      }
      my $cd = $pos - $cd_size; next if $cd < 0 || $cd_n == 0;
      next unless substr($d, $cd, 4) eq "PK\x01\x02";
      my $start = $cd - $cd_off; next if $start < 0;
      next unless substr($d, $start, 4) eq "PK\x03\x04";
      my $end = $pos + 22 + $clen; $end = length $d if $end > length $d;
      my $out = sprintf "%s/carved-%d.zip", $scr, $n++;
      open my $o, ">:raw", $out or die "license-check: cannot write $out: $!\n";
      print $o substr($d, $start, $end - $start); close $o or die "license-check: write $out: $!\n";
      print "C\tzip\t$loc\@$start (embedded zip)\t$out\n";
    }
  }
  print "N\t$gone\n" if $gone;
} elsif ($cmd eq "stream") {
  local $/; my $d = <STDIN>; $d = "" unless defined $d;
  if (my $m = tar_members($d)) { scan_member("$args[0]!$_->[0]", $_->[0], $_->[1]) for @$m; }
  else { scan_content($args[0], $d); }
} elsif ($cmd eq "zip") {
  # every member of one zip: content scan, nested containers written out for the caller
  my ($file, $label, $scr, $depth) = @args;
  require IO::Uncompress::Unzip;
  my $z = IO::Uncompress::Unzip->new($file, Transparent => 0, Strict => 1)
    or die "license-check: $label: $IO::Uncompress::Unzip::UnzipError\n";
  my ($count, $i, $status) = (0, 0, 1);
  while ($status > 0) {
    my $hi = $z->getHeaderInfo or die "license-check: $label: no member header\n";
    my $name = $hi->{Name};
    my ($d, $buf, $r) = ("", "");
    $d .= $buf while ($r = $z->read($buf)) > 0;
    die "license-check: $label!$name: $IO::Uncompress::Unzip::UnzipError\n" if $r < 0;
    unless ($name =~ m{/\z}) {
      $count++;
      my $loc = "$label!$name";
      scan_member($loc, $name, $d);
      my $t = magic($d, $name);
      if ($t eq "x7z" || ($t eq "" && $name =~ /\.(7z|rar|lz4|lzma|z)\z/i)) { print "x\t$loc (unsupported compression)\n" }
      elsif ($t ne "") {
        my $out = sprintf "%s/nested-%d-%d", $scr, $depth, $i++;
        open my $o, ">:raw", $out or die "license-check: cannot write $out: $!\n";
        print $o $d; close $o or die "license-check: write $out: $!\n";
        print "C\t$t\t$loc\t$out\n";
      }
    }
    $status = $z->nextStream;
    die "license-check: $label: $IO::Uncompress::Unzip::UnzipError\n" if $status < 0;
  }
  print "M\t$count\n";
} elsif ($cmd eq "batch") {
  # history: every unique blob once. stdin = `git cat-file --batch` output; <map> lines are
  # <commit>\t<blob>\t<path>; each candidate line is classified for every commit:path holding it.
  my ($map, $scr) = @args;
  my %where;
  open my $m, "<", $map or die "license-check: $map: $!\n";
  while (my $r = <$m>) { chomp $r; my ($sha, $blob, $path) = split /\t/, $r, 3; push @{$where{$blob}}, [$sha, $path]; }
  close $m;
  binmode STDIN;
  while (my $hdr = <STDIN>) {
    chomp $hdr;
    my ($oid, $type, $size) = split / /, $hdr;
    die "license-check: git cat-file: $hdr\n" unless defined $size && $type eq "blob" && $where{$oid};
    my ($d, $got) = ("", 0);
    while ($got < $size) {
      my $r = read STDIN, $d, $size - $got, $got;
      die "license-check: short read from git cat-file\n" unless $r; $got += $r;
    }
    read STDIN, my $nl, 1;
    my @c = candidates($d);
    for my $w (@{$where{$oid}}) {
      my ($sha, $path) = @$w;
      classify_line("$sha:$path", $_->[0], $_->[1]) for @c;
    }
    my $t = magic($d, $where{$oid}[0][1]);
    next if $t eq "";
    if ($t eq "x7z") { print "x\t$_->[0]:$_->[1] (7z archive)\n" for @{$where{$oid}}; next }
    my $out = "$scr/blob-$oid";
    open my $o, ">:raw", $out or die "license-check: cannot write $out: $!\n";
    print $o $d; close $o or die "license-check: write $out: $!\n";
    # inspect once per (blob, path) as the first commit; E lines copy its hits to the others
    my %byp; push @{$byp{$_->[1]}}, $_->[0] for @{$where{$oid}};
    for my $path (sort keys %byp) {
      my @s = @{$byp{$path}};
      print "C\t$t\t$s[0]:$path\t$out\n";
      print "E\t$s[0]:$path\t$_:$path\n" for @s[1 .. $#s];
    }
  }
} else { die "license-check: bad scanner command $cmd\n" }
'
SCAN_MODE=tree      # tree|dir|history|artifacts
SCAN_OUT=/dev/null  # hits file the scanners append to
SCAN_STRICT=""      # history: file of commits held to the strict rule of check (a)
SCAN_README=""      # README.md of the commit being checked (file), for README.md inside archives
scan() { LC_MODE="$SCAN_MODE" LC_ID="$ID" LC_URL="$URL" LC_FP="$FINGERPRINTS" LC_WORDS="$WORDS" LC_ALLOW="$ALLOW" \
         LC_ELECTION="$ELECTION" LC_STRICT="$SCAN_STRICT" LC_README="$SCAN_README" perl -e "$P" "$@"; }
readme_ref() { # readme_ref <git work tree>: SCAN_README = its HEAD:README.md, or "" when there is none
    SCAN_README=""
    if git -C "$1" cat-file -e HEAD:README.md 2>/dev/null; then
        git -C "$1" show HEAD:README.md > "$SCR/readme-ref" || die "git show HEAD:README.md failed in $1"
        SCAN_README="$SCR/readme-ref"
    fi
}

# Cargo.toml hits (<loc>\0<lineno>[:\0]<content>) whose match is not only inside a TOML comment.
P_TOML='
my $re = qr/$ENV{LC_ENT}/;
while (my $rec = <STDIN>) {
  chomp $rec;
  my ($loc, $ln, $text) = $rec =~ /\A(.*?)\0(\d+)[\0:](.*)\z/s or do { print "ERR\tunparsable record\n"; next };
  $loc =~ s{^\./}{}; (my $code = $text) =~ s/#.*//;
  print "b\t$loc:$ln:$text\n" if $code =~ $re;
}
'
toml_filter() { LC_ENT="$ENT_PL" perl -e "$P_TOML"; }

check_errs() { # die if a scanner reported an internal error
    local e; e="$(hits ERR "$1")"
    [ -z "$e" ] || die "$e"
}

# ---- archives and compressed files -----------------------------------------------------------
decomp_cmd() { # decomp_cmd <type>: command that decompresses stdin to stdout
    case "$1" in
        gz) echo "gunzip -c" ;; zst) echo "zstd -dcq" ;; xz) echo "xz -dc" ;; bz2) echo "bzip2 -dc" ;;
        br) if command -v brotli >/dev/null; then echo "brotli -dc"; else echo "node $ROOT/tests/lib/unbrotli.cjs"; fi ;;
        *) die "no decompressor for $1" ;;
    esac
}
ZIPS=0; CARVED=0
scan_compressed() { # scan_compressed <type> <label>: compressed content on stdin
    local cmd
    cmd="$(decomp_cmd "$1")"
    if command -v "${cmd%% *}" >/dev/null; then
        $cmd | scan stream "$2" >> "$SCAN_OUT"
    else
        cat > /dev/null
        printf 'x\t%s (%s not installed)\n' "$2" "${cmd%% *}" >> "$SCAN_OUT"
    fi
}
scan_zip() { # scan_zip <zipfile> <label> <depth>
    local zip="$1" label="$2" depth="$3" members raw="$SCR/raw-zip-$3" listed read_
    if [ "$depth" -gt 3 ]; then printf 'x\t%s (archive nested deeper than 3)\n' "$label" >> "$SCAN_OUT"; return 0; fi
    ZIPS=$((ZIPS + 1))
    members="$(unzip -Z1 "$zip")" || die "unzip -Z1 failed on $label"
    printf '%s\n' "$members" | g -i -E "$NAME_SEL_LICENCE" | sed "s|^|c	$label!|" >> "$SCAN_OUT"
    printf '%s\n' "$members" | g -i -E "$NAME_SEL_MODULE" | sed "s|^|e	$label!|" >> "$SCAN_OUT"
    scan zip "$zip" "$label" "$SCR" "$depth" > "$raw"
    check_errs "$raw"
    # every member in the central directory must have been read
    listed="$(printf '%s\n' "$members" | g -c -v -E '(^|/)$')"
    read_="$(hits M "$raw")"
    [ "$listed" = "$read_" ] || die "$label: $listed members listed but $read_ read"
    g -v -E '^(C|M)'$'\t' "$raw" >> "$SCAN_OUT"
    inspect_containers "$raw" / $((depth + 1))
}
inspect_containers() { # inspect_containers <file with C lines> <dir paths are relative to> [<depth>]
    local t typ label file
    while IFS=$'\t' read -r t typ label file; do
        [ "$t" = C ] || continue
        case "$file" in /*) ;; *) file="$2/$file" ;; esac
        case "$typ" in
            zip) case "$label" in *"(embedded zip)") CARVED=$((CARVED + 1)) ;; esac
                 scan_zip "$file" "$label" "${3:-1}" ;;
            *)   scan_compressed "$typ" "$label" < "$file" ;;
        esac
    done < "$1"
}
scan_list() { # scan_list <NUL list> <dir to run in> <carve 0|1>: scan files + their containers
    local list="$1" dir="$2" carve="$3" raw="$SCR/raw-$SCAN_MODE"
    (cd "$dir" && scan files "$carve" "$SCR" < "$list") > "$raw"
    check_errs "$raw"
    g -v -E '^(C|N)'$'\t' "$raw" >> "$SCAN_OUT"
    local gone; gone="$(g -E '^N'$'\t' "$raw" | cut -f2)"
    if [ -n "$gone" ]; then echo "note: $gone files vanished while being scanned (changed by a concurrent build)"; fi
    inspect_containers "$raw" "$dir"
}

# ---- working tree / <dir> --------------------------------------------------------------------
check_tree() { # check_tree <dir> <tree|dir>
    local dir="$1" mode="$2" top="" tag
    tag="$(printf '%s' "$dir" | tr -c 'A-Za-z0-9._-' '_' | tail -c 80)"
    local list="$SCR/list-$tag" found="$SCR/hits-$tag"
    if top="$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null)" && [ "$(cd "$top" && pwd -P)" = "$dir" ]; then
        git -C "$dir" ls-files -z --cached --others --exclude-standard > "$list.all"
        readme_ref "$dir"
    else
        (cd "$dir" && find . -type d \( -name node_modules -o -name .git \) -prune -o -type f -print0) > "$list.all"
        SCAN_README=""
    fi
    # drop tracked files deleted from the working tree (nothing to scan)
    (cd "$dir" && perl -0 -ne 'chomp; print "$_\0" if -f $_' < "$list.all") > "$list"
    local n; n="$(tr -cd '\0' < "$list" | wc -c | tr -d ' ')"
    if [ "$mode" = tree ]; then echo "license-check: working tree $dir ($n files)"; else echo "license-check: directory $dir ($n files)"; fi
    [ "$n" -gt 0 ] || die "no files to check in $dir"

    : > "$found"
    SCAN_MODE="$mode"; SCAN_OUT="$found"
    scan_list "$list" "$dir" 0
    (cd "$dir" && tr '\0' '\n' < "$list" | g -E '(^|/)Cargo\.toml$' | tr '\n' '\0') > "$list.cargo"
    if [ -s "$list.cargo" ]; then
        (cd "$dir" && xg -n -H --null -E "$ENT_RE" -- < "$list.cargo") | toml_filter >> "$found"
    fi
    check_errs "$found"
    local a b c d e f g_ h x
    a="$(hits a "$found")"
    if [ "$mode" = tree ]; then
        report a "no SEL licence identifier (only the MODIFICATIONS.md election sentence)" "SEL identifier in tracked files (strict: only the MODIFICATIONS.md election sentence may name it)" "$a"
    else
        report a "no SEL-only licence identifier" "SEL identifier outside a dual AGPL expression" "$a"
    fi
    b="$(hits b "$found")"
    report b "no enterprise feature in any Cargo.toml" "enterprise feature defined or enabled" "$b"
    c="$(names "$list" "$NAME_SEL_LICENCE"; hits c "$found")"
    report c "no SEL licence file" "SEL licence file present" "$c"
    if [ "$mode" = tree ]; then
        d="$(if [ -e "$ROOT/.gitmodules" ]; then echo ".gitmodules"; fi
             git -C "$ROOT" ls-files -s | awk '$1=="160000"{print $4}')"
        report d "no submodules" "submodules present" "$d"
    fi
    e="$(names "$list" "$NAME_SEL_MODULE"; hits e "$found")"
    report e "no SEL-only WebUI modules (*.sel.ts)" "SEL-only WebUI modules present" "$e"
    f="$(hits f "$found")"
    report f "no download of the prebuilt (SEL) Stalwart WebUI in vendor code" "prebuilt Stalwart WebUI download referenced" "$f"
    g_="$(hits g "$found")"
    report g "no SEL licence text" "SEL licence text present" "$g_"
    h="$(hits h "$found")"
    report h "no removed WebUI enterprise module fingerprints" "WebUI enterprise module fingerprints present" "$h"
    x="$(hits x "$found")"
    report x "every archive and compressed file inspected" "archives that could not be inspected" "$x"
}

# ---- history ---------------------------------------------------------------------------------
check_history() {
    cd "$ROOT"
    git rev-parse --git-dir >/dev/null || die "$ROOT is not a git repository"
    local commits n found="$SCR/hits-history" names_f="$SCR/names-history" sha
    if [ -n "$HIST_REF" ]; then
        git rev-parse -q --verify "$HIST_REF^{commit}" >/dev/null || die "not a commit: $HIST_REF"
        commits="$(git rev-list "$HIST_REF" | sort -u)"
    else
        commits="$(git rev-list --all --reflog | sort -u)"
    fi
    n="$(printf '%s\n' "$commits" | g -c .)"
    echo "license-check: history of $ROOT${HIST_REF:+ reachable from $HIST_REF} ($n commits)"
    [ "$n" -gt 0 ] || die "no commits"
    # strict rule of check (a): STRICT_FROM and every commit descending from it
    git cat-file -e "$STRICT_FROM^{commit}" 2>/dev/null \
        || die "STRICT_FROM commit $STRICT_FROM is not in this repository (shallow clone?)"
    SCAN_STRICT="$SCR/strict-commits"
    { printf '%s\n' "$commits" | git rev-list --stdin --ancestry-path "^$STRICT_FROM"
      printf '%s\n' "$commits" | g -x -F "$STRICT_FROM"; } | sort -u > "$SCAN_STRICT"
    echo "license-check: strict SEL identifier rule for $(wc -l < "$SCAN_STRICT" | tr -d ' ') of them (from ${STRICT_FROM:0:12} on), dual rule for the rest"
    : > "$found"; : > "$names_f"; : > "$SCR/history-map"
    SCAN_MODE=history; SCAN_OUT="$found"
    for sha in $commits; do
        gg -a -n -z -E "$ENT_RE" "$sha" -- '*Cargo.toml' | toml_filter >> "$found"
        git -c core.quotePath=false ls-tree -r --full-tree "$sha" > "$SCR/tree-commit"
        awk -F '\t' -v s="$sha" '{split($1, a, " "); if (a[2]=="blob") print s "\t" a[3] "\t" $2}' "$SCR/tree-commit" >> "$SCR/history-map"
        awk -F '\t' -v s="$sha" '{print s ":" $2}' "$SCR/tree-commit" >> "$names_f"
        awk -F '\t' -v s="$sha" '{split($1, a, " "); if (a[2]=="commit" || $2==".gitmodules") print "d\t" s ":" $2}' "$SCR/tree-commit" >> "$found"
    done
    # every unique blob of every commit, read once
    cut -f2 "$SCR/history-map" | sort -u > "$SCR/history-blobs"
    echo "license-check: $(wc -l < "$SCR/history-blobs" | tr -d ' ') unique blobs"
    git cat-file --batch < "$SCR/history-blobs" | scan batch "$SCR/history-map" "$SCR" > "$SCR/raw-history"
    check_errs "$SCR/raw-history"
    g -v -E '^(C|E)'$'\t' "$SCR/raw-history" >> "$found"
    : > "$SCR/hits-history-containers"
    SCAN_OUT="$SCR/hits-history-containers"
    inspect_containers "$SCR/raw-history" "$ROOT"
    # the same compressed blob in other commits has the same hits
    perl -e '
        open my $r, "<", $ARGV[0] or die "license-check: $ARGV[0]: $!\n"; my %e;
        while (<$r>) { chomp; my ($t, $from, $to) = split /\t/; push @{$e{$from}}, $to if $t eq "E"; }
        while (my $l = <STDIN>) {
            print $l; my ($c, $m) = split /\t/, $l, 2;
            my ($key) = $m =~ /\A([0-9a-f]{40}:[^!]*?)(?=!|:\d+:| \()/;
            next unless defined $key && $e{$key};
            for my $to (@{$e{$key}}) { (my $n = $m) =~ s/\A\Q$key\E/$to/; print "$c\t$n"; }
        }' "$SCR/raw-history" < "$SCR/hits-history-containers" >> "$found"
    SCAN_OUT="$found"
    check_errs "$found"
    # split known pre-existing history hits (exact commit + check + path) from real failures
    local real="$SCR/hits-history-real" warnf="$SCR/hits-history-known"
    # --ref <ref>: strict, KNOWN_HISTORY is not applied (every hit fails)
    if [ -n "$HIST_REF" ]; then : > "$SCR/known-history"
    else printf '%s\n' "$KNOWN_HISTORY" | awk 'NF==3{print $2 "\t" $1 ":" $3 ":"}' > "$SCR/known-history"; fi
    perl -e '
        open my $k, "<", $ARGV[0] or die "license-check: $ARGV[0]: $!\n";
        my @k = map { chomp; [split /\t/] } <$k>;
        open my $w, ">", $ARGV[1] or die "license-check: $ARGV[1]: $!\n";
        while (my $l = <STDIN>) {
            my ($c, $m) = split /\t/, $l, 2; my $known = 0;
            for (@k) { if ($c eq $_->[0] && index($m, $_->[1]) == 0) { $known = 1; last } }
            if ($known) { print $w $l } else { print $l }
        }
        close $w or die' "$SCR/known-history" "$warnf" < "$found" > "$real"
    local a b c d e f g_ h x
    a="$(hits a "$real")"
    report a "no SEL licence identifier in any commit (strict from ${STRICT_FROM:0:12}, dual rule before)" "SEL identifier in history" "$a"
    b="$(hits b "$real")"
    report b "no enterprise feature in any commit" "enterprise feature in history" "$b"
    c="$(g -i -E "^[0-9a-f]{40}:(.*/)?$ID_ERE[^/]*\$" "$names_f"; hits c "$real")"
    report c "no SEL licence file in any commit" "SEL licence file in history" "$c"
    d="$(hits d "$real")"
    report d "no submodules in any commit" "submodules in history" "$d"
    e="$(g -i -E "^[0-9a-f]{40}:.*$NAME_SEL_MODULE" "$names_f"; hits e "$real")"
    report e "no SEL-only WebUI modules in any commit" "SEL-only WebUI modules in history" "$e"
    local kc kw
    for kc in a b c d e f g h x; do
        kw="$(hits "$kc" "$warnf")"
        if [ -n "$kw" ]; then
            echo "WARN ($kc): known pre-existing history (KNOWN_HISTORY), in these exact commits:"
            printf '%s\n' "$kw" | awk 'NR<=20{print "  " $0} END{if (NR>20) print "  ... (" NR " lines)"}'
        fi
    done
    f="$(hits f "$real")"
    report f "no download of the prebuilt (SEL) Stalwart WebUI in vendor code in any other commit" "prebuilt Stalwart WebUI download referenced in history" "$f"
    g_="$(hits g "$real")"
    report g "no SEL licence text in any commit" "SEL licence text in history" "$g_"
    h="$(hits h "$real")"
    report h "no removed WebUI enterprise module fingerprints in any commit" "WebUI enterprise module fingerprints in history" "$h"
    x="$(hits x "$real")"
    report x "every archive and compressed file in history inspected" "archives in history that could not be inspected" "$x"
}

# ---- artifacts -------------------------------------------------------------------------------
report_artifacts() { # report_artifacts <hits file>
    local found="$1" a c e f g_ h x
    check_errs "$found"
    echo "license-check: $ZIPS zip archives inspected ($CARVED carved out of other files)"
    a="$(hits a "$found")";  report a "no SEL-only licence identifier in artifacts" "SEL identifier in artifacts" "$a"
    c="$(hits c "$found")";  report c "no SEL licence file in artifacts" "SEL licence file in artifacts" "$c"
    e="$(hits e "$found")";  report e "no SEL-only WebUI modules in artifacts" "SEL-only WebUI modules in artifacts" "$e"
    f="$(hits f "$found")";  report f "no prebuilt (SEL) Stalwart WebUI URL in artifacts" "prebuilt Stalwart WebUI URL in artifacts" "$f"
    g_="$(hits g "$found")"; report g "no SEL licence text in artifacts" "SEL licence text in artifacts" "$g_"
    h="$(hits h "$found")";  report h "no removed WebUI enterprise module fingerprints in artifacts" "WebUI enterprise module fingerprints in artifacts" "$h"
    x="$(hits x "$found")";  report x "every archive and compressed file inspected" "archives that could not be inspected" "$x"
}

check_artifacts() { # check_artifacts [<dir>]
    local found="$SCR/hits-artifacts" list="$SCR/list-artifacts" d sub n
    : > "$found"; : > "$list"
    SCAN_MODE=artifacts; SCAN_OUT="$found"
    if git -C "$ROOT" rev-parse --git-dir >/dev/null 2>&1; then readme_ref "$ROOT"; else SCAN_README=""; fi
    if [ $# -eq 1 ]; then
        (cd "$1" && find . -type f -print0) > "$list"
        n="$(tr -cd '\0' < "$list" | wc -c | tr -d ' ')"
        echo "license-check: artifacts in $1 ($n files, every file, no allowlist)"
        [ "$n" -gt 0 ] || die "no files in $1"
        names "$list" "$NAME_SEL_LICENCE" | sed 's/^/c	/' >> "$found"
        names "$list" "$NAME_SEL_MODULE" | sed 's/^/e	/' >> "$found"
        scan_list "$list" "$1" 1
        report_artifacts "$found"
        return 0
    fi
    echo "license-check: artifacts of $ROOT"
    echo "note: quarantine/ is NOT scanned: it holds the quarantined upstream WebUI download (SEL code) on purpose and must never be committed"
    local rc=0; git -C "$ROOT" check-ignore -q quarantine/ || rc=$?
    case "$rc" in
        0) echo "ok   (q): quarantine/ is git-ignored" ;;
        1) echo "FAIL (q): quarantine/ is not git-ignored (add it to .gitignore)"; fail=1 ;;
        *) die "git check-ignore failed (exit $rc)" ;;
    esac
    echo "note: run/credentials.env is not read (secrets)"
    for d in bin run; do
        if [ -d "$ROOT/$d" ]; then
            (cd "$ROOT" && find "$d" -type f ! -path run/credentials.env -print0) >> "$list"
        else
            echo "note: $d/ not present"
        fi
    done
    local srcs=() SKIP_SRCS=()
    if [ -d "$ROOT/build" ]; then
        for sub in "$ROOT"/build/*/; do
            sub="${sub%/}"
            case "${sub##*/}" in target*|license-check|apps) continue ;; esac
            if [ -f "$sub/.git" ] && [ "$(cd "$sub" && git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" = "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)" ]; then
                # a worktree of this repository at some commit: that is history (--history checks it)
                echo "note: build/${sub##*/} is a worktree of this repository (covered by --history), skipped"
                srcs+=("$sub"); SKIP_SRCS+=("$sub"); continue
            fi
            if [ -e "$sub/.git" ] || [ -e "$sub/package.json" ] || [ -e "$sub/Cargo.toml" ]; then srcs+=("$sub"); fi
        done
        # Not artifacts: logs of earlier checks and builds (they quote the markers they found) and
        # the port-tool test's synthetic copies of this source tree.
        local prune=( -path build/license-check -o -path 'build/target*' -o -name node_modules -o -name target -o -name .git
                      -o -path 'build/*logs' -o -path 'build/*/logs' -o -path 'build/*/test-logs' -o -path build/port-tool-test )
        for sub in ${srcs[@]+"${srcs[@]}"}; do prune+=( -o -path "build/${sub##*/}" ); done
        (cd "$ROOT" && find build \( "${prune[@]}" \) -prune -o -type f -print0) >> "$list"
        (cd "$ROOT" && find build -maxdepth 4 -type f -path 'build/target*' \
            \( -path 'build/target*/release/*' -o -path 'build/target*/debug/*' \
               -o -path 'build/target*/*/release/*' -o -path 'build/target*/*/debug/*' \) \
            ! -path '*/deps/*' ! -path 'build/target*/*/build/*' ! -path '*/incremental/*' \
            ! -path '*/.fingerprint/*' ! -path '*/examples/*' \
            ! -name '*.d' ! -name '*.rlib' ! -name '*.rmeta' ! -name '.*' -print0) >> "$list"
    else
        echo "note: build/ not present"
    fi
    n="$(tr -cd '\0' < "$list" | wc -c | tr -d ' ')"
    echo "license-check: scanning $n artifact files"
    [ "$n" -gt 0 ] || [ ${#srcs[@]} -gt 0 ] || die "nothing to scan (no bin/, build/ or run/)"
    names "$list" "$NAME_SEL_LICENCE" | sed 's/^/c	/' >> "$found"
    names "$list" "$NAME_SEL_MODULE" | sed 's/^/e	/' >> "$found"
    if [ "$n" -gt 0 ]; then scan_list "$list" "$ROOT" 1; fi
    report_artifacts "$found"
    for sub in ${srcs[@]+"${srcs[@]}"}; do
        case " ${SKIP_SRCS[*]+${SKIP_SRCS[*]}} " in *" $sub "*) continue ;; esac
        echo "license-check: build/${sub##*/} is a source tree; checked like <dir> mode"
        check_tree "$sub" dir
    done
}

case "${1:-}" in
    --history)
        HIST_REF=""
        if [ $# -eq 3 ] && [ "$2" = --ref ]; then HIST_REF="$3"
        else [ $# -eq 1 ] || die "usage: $0 --history [--ref <ref>]"; fi
        check_history ;;
    --artifacts)
        if [ $# -eq 2 ]; then
            [ -d "$2" ] || die "no such directory: $2"
            check_artifacts "$(cd "$2" && pwd -P)"
        else
            [ $# -eq 1 ] || die "usage: $0 --artifacts [<dir>]"
            check_artifacts
        fi ;;
    -h|--help) awk 'NR>1 && /^#/{sub(/^# ?/,""); print; next} NR>1{exit}' "$0"; exit 0 ;;
    "") check_tree "$ROOT" tree ;;
    -*) die "unknown option: $1" ;;
    *) [ $# -eq 1 ] || die "usage: $0 [<dir>|--history|--artifacts [<dir>]]"
       [ -d "$1" ] || die "no such directory: $1"
       check_tree "$(cd "$1" && pwd -P)" dir ;;
esac

if [ "$fail" -ne 0 ]; then
    echo "license-check: FAILED"
    exit 1
fi
echo "license-check: passed"
