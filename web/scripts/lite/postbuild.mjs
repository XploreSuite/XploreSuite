#!/usr/bin/env node
// Writes the deployer-facing files into out/ after `next build` exported the
// shells: runtime config, policy, manifest, the root locale shim and the host
// snippets. Everything is derived from the LITE_* env the build ran with.
//
// The Stalwart target (`LITE_TARGET=stalwart`) writes a different set: the
// entry document Stalwart serves for every route, config/policy/manifest that
// follow the runtime mount, no host snippets, no 404.html - moves the inline
// scripts of its shells into files, and packs out/ into bulwark-lite-stalwart.zip.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  APP_MANIFEST_FILE, STALWART_BOOT_FILE, STALWART_DEFAULT_PREFIX, STALWART_EXCLUDED_DIRS, STALWART_EXCLUDED_FILES, STALWART_ZIP_NAME,
  buildCaddyExample, buildConnectorCapabilities, buildHeaders, buildLiteConfig, buildLitePolicy, buildManifest, buildNginxExample, buildNotFoundShim, buildReadme, readNotFoundMessages, buildRedirects, buildRootRedirect,
  buildStalwartAppManifest, buildStalwartBootScript, buildStalwartEntry, buildStalwartManifest,buildStalwartReadme, buildZip, collectZipEntries, stalwartPrefixProblems, discoverBuiltLocales, discoverShellDirs, findSegmentPrefetchDirs, isMainModule, makeBuildId, moveShellScriptsToFiles, normalizeBasePath, parentOriginOf, parseLiteTarget, readConnectorTargets, resolveRepoRoot,
  withFrameGuard, withScriptHashCsp,
} from "./lib.mjs";
import { hintPageScripts } from "../compile-hints.mjs";
import { createRequire } from "node:module";

/**
 * The target as lite-build.json records it (shipped in the bundle): the Application
 * target is "application" there, not the build flag's name; verify.mjs reads both.
 */
export function recordedTargetName(target) {
  return target === "stalwart" ? "application" : target;
}

const repoRoot = resolveRepoRoot(import.meta.url);

export function runPostbuild({ root = repoRoot, env = process.env, log = console.log } = {}) {
  const outDir = join(root, "out");
  if (!existsSync(outDir)) throw new Error(`[lite] ${outDir} does not exist - run the export first`);

  const target = parseLiteTarget([], env);
  const basePath = normalizeBasePath(env.NEXT_PUBLIC_BASE_PATH);
  if (target === "stalwart" && basePath) throw new Error("[lite] the Stalwart target learns its mount prefix at runtime; unset NEXT_PUBLIC_BASE_PATH");
  const locales = discoverBuiltLocales(outDir);
  if (locales.length === 0) throw new Error("[lite] no locale shells found under out/ (expected out/<locale>/mail/index.html)");
  const defaultLocale = (env.NEXT_PUBLIC_DEFAULT_LOCALE ?? "").trim() || "en";

  let version = "0.0.0";
  try {
    version = readFileSync(join(root, "VERSION"), "utf8").trim();
  } catch {
    // no VERSION file
  }
  const commit = (env.GIT_COMMIT ?? "").trim().slice(0, 7) || "local";
  const buildId = (env.NEXT_PUBLIC_LITE_BUILD_ID ?? "").trim() || makeBuildId({ version, commit });

  // A connector page for a target the export can't open would only lead to its 404.
  for (const { name, lite } of readConnectorTargets()) {
    if (!lite) rmSync(join(outDir, "connector", name), { recursive: true, force: true });
  }

  const config = buildLiteConfig(env, { target });
  const files = target === "stalwart"
    ? stalwartFiles({ outDir, config, locales, defaultLocale, version, commit, buildId, env })
    : staticFiles({ config, basePath, locales, defaultLocale, version, commit, notFoundMessages: readNotFoundMessages(root, locales) });
  files["lite-build.json"] = JSON.stringify({ version, commit, target: recordedTargetName(target), buildId, basePath, locales, builtAt: new Date().toISOString() }, null, 2) + "\n";

  mkdirSync(outDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(outDir, name), content);
  }
  // The Stalwart target rewrites its shells for the mount at runtime, so it
  // moves their scripts into files below (see buildStalwartEntryCsp).
  if (target === "static") {
    // First script of every page, so its hash goes into the policy below.
    applyFrameGuard(outDir, { parentOrigin: parentOriginOf(env.NEXT_PUBLIC_PARENT_ORIGIN) });
    // With the switch on at build time the page policy also fences off
    // outside hosts (#903). config.json can still be edited afterwards; a
    // switch turned on there relies on the in-app checks and the web
    // server's own policy (see the third-party traffic docs).
    const pages = applyScriptHashCsp(outDir, config.noThirdPartyTraffic
      ? { noThirdParty: true, connectSrc: liteConnectSrc(config) }
      : {});
    log(`[lite] pinned the inline scripts of ${pages} pages with a <meta> CSP`);
  }
  log(`[lite] wrote ${Object.keys(files).length} files into out/ (${target} target, ${locales.length} locales, base path ${target === "stalwart" ? "runtime" : basePath || "/"})`);
  // Turbopack has no hook for Chrome's compile hint (scripts/compile-hints.mjs):
  // the scripts the pages start with get it here, before anything is packed.
  const hinted = hintPageScripts(outDir);
  log(`[lite] marked ${hinted.length} start-up scripts for Chrome to compile while they download`);
  const stripped = stripPublicComments(root, outDir);
  log(`[lite] took the comments out of ${stripped} scripts and style sheets copied from public/`);

  let zipPath = null;
  if (target === "stalwart") {
    const moved = moveStalwartShellScripts(outDir, { buildId });
    log(`[lite] moved the inline scripts of ${moved.pages} pages into ${moved.files} files`);
    zipPath = join(root, STALWART_ZIP_NAME);
    const zip = buildZip(collectZipEntries(outDir));
    writeFileSync(zipPath, zip);
    log(`[lite] packed ${STALWART_ZIP_NAME}: ${(zip.length / 1024 / 1024).toFixed(1)} MB`);
  }
  return { outDir, locales, basePath, target, buildId, zipPath, files: Object.keys(files) };
}

/**
 * The scripts and style sheets public/ holds as written (the service workers,
 * the push logic, the workers built into public/, the brand shell, theme CSS) go
 * into the bundle without their comments: whitespace and comments only, every
 * name and statement stays, so they run exactly as before. Licence banners
 * (`/*! ... *\/`, `@license`) go too, also from the chunks under _next/ that still
 * carry one: the bundle carries the licence texts in its LICENSE, NOTICE and
 * THIRD_PARTY_LICENSES files (tools/add-notices-to-bundle.sh). Returns how many
 * files changed.
 */
export function stripPublicComments(root, outDir) {
  const publicDir = join(root, "public");
  if (!existsSync(publicDir)) return 0;
  let count = 0;
  const walk = (rel) => {
    for (const entry of readdirSync(join(publicDir, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(name);
        continue;
      }
      const loader = /\.(?:js|mjs|cjs)$/.test(entry.name) ? "js" : entry.name.endsWith(".css") ? "css" : null;
      const target = join(outDir, name);
      if (!loader || !existsSync(target)) continue;
      const source = readFileSync(target, "utf8");
      const out = stripComments(source, loader, name);
      if (out !== source) {
        writeFileSync(target, out);
        count += 1;
      }
    }
  };
  walk("");
  const nextDir = join(outDir, "_next");
  const walkNext = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walkNext(path);
        continue;
      }
      const loader = /\.(?:js|mjs)$/.test(entry.name) ? "js" : entry.name.endsWith(".css") ? "css" : null;
      if (!loader) continue;
      const source = readFileSync(path, "utf8");
      if (!LEGAL_COMMENT.test(source)) continue;
      writeFileSync(path, stripComments(source, loader, path));
      count += 1;
    }
  };
  walkNext(nextDir);
  return count;
}

/** A licence banner a minifier keeps: `/*!`, `//!`, `@license` or `@preserve`. */
const LEGAL_COMMENT = /\/\*!|\/\/!|@license|@preserve/;

/** One file without comments, whitespace minified; names and code untouched. */
export function stripComments(source, loader, name = "(source)") {
  try {
    // Loaded on first use: only a build strips anything, and esbuild refuses to load in a browser-like test environment.
    const { transformSync } = createRequire(import.meta.url)("esbuild");
    return transformSync(source, { loader, minifyWhitespace: true, minifyIdentifiers: false, minifySyntax: false, legalComments: "none", charset: "utf8" }).code;
  } catch (err) {
    throw new Error(`[lite] could not take the comments out of ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function liteConnectSrc(config) {
  return config.allowCustomJmapEndpoint || !config.jmapServerUrl ? "*" : new URL(config.jmapServerUrl).origin;
}

function staticFiles({ config, basePath, locales, defaultLocale, version, commit, notFoundMessages }) {
  const connectSrc = liteConnectSrc(config);
  const noThirdParty = config.noThirdPartyTraffic === true;
  return {
    "config.json": JSON.stringify(config, null, 2) + "\n",
    "policy.json": JSON.stringify(buildLitePolicy(), null, 2) + "\n",
    // The file form of /api/connector/capabilities - a static export has no
    // route handlers, and a connector probing this instance needs an answer.
    "connector.json": buildConnectorCapabilities({ appName: config.appName, version, basePath }),
    "manifest.webmanifest": JSON.stringify(buildManifest({ appName: config.appName, basePath }), null, 2) + "\n",
    "index.html": buildRootRedirect({ basePath, locales, defaultLocale }),
    // Replaces Next's default not-found page: only this shim replays deep links
    // on hosts without rewrite rules (see buildNotFoundShim).
    "404.html": buildNotFoundShim({ basePath, locales, defaultLocale, messages: notFoundMessages }),
    "_redirects": buildRedirects({ basePath, locales }),
    "_headers": buildHeaders({ basePath, connectSrc, noThirdParty }),
    "nginx.conf.example": buildNginxExample({ basePath, connectSrc, noThirdParty }),
    "Caddyfile.example": buildCaddyExample({ basePath, connectSrc, noThirdParty }),
    "LITE-README.md": buildReadme({ version, commit, basePath, locales, jmapServerUrl: config.jmapServerUrl, demoMode: config.demoMode }),
  };
}

/** XploreSuite: LITE_STALWART_HOME_PREFIX (default STALWART_DEFAULT_PREFIX, /webmail), checked like a urlPrefix. */
export function stalwartHomePrefix(env = process.env) {
  const raw = (env.LITE_STALWART_HOME_PREFIX ?? "").trim();
  if (!raw) return STALWART_DEFAULT_PREFIX;
  const problems = stalwartPrefixProblems(raw);
  if (problems.length > 0) throw new Error(`[lite] LITE_STALWART_HOME_PREFIX: ${problems.join("; ")}`);
  return `/${raw.replace(/^\/+/, "").replace(/\/+$/, "")}`;
}

function stalwartFiles({ outDir, config, locales, defaultLocale, version, commit, buildId, env }) {
  // Next's default not-found page and the static-host helpers have no place
  // in a bundle Stalwart serves: unknown paths always get the entry document.
  for (const name of STALWART_EXCLUDED_FILES) rmSync(join(outDir, name), { force: true });
  for (const name of STALWART_EXCLUDED_DIRS) rmSync(join(outDir, name), { recursive: true, force: true });
  for (const dir of findSegmentPrefetchDirs(outDir)) rmSync(dir, { recursive: true, force: true });
  // Stalwart serves .mjs as application/octet-stream, which browsers refuse
  // for module workers (pdf.js); lib/lite.ts liteMountedAssetUrl asks for these.
  for (const { name, data } of collectZipEntries(join(outDir, "_next"))) {
    if (name.endsWith(".mjs")) writeFileSync(join(outDir, "_next", `${name.slice(0, -4)}.js`), data);
  }
  const shellLocale = locales.includes(defaultLocale) ? defaultLocale : locales[0];
  const shells = discoverShellDirs(outDir, shellLocale);
  // XploreSuite: the mount that runs sign-in and mail when the bundle is also mounted at /admin and /account.
  const home = stalwartHomePrefix(env);
  return {
    "index.html": buildStalwartEntry({ locales, shells, defaultLocale, buildId, appName: config.appName, home }),
    "config.json": JSON.stringify(config, null, 2) + "\n",
    "policy.json": JSON.stringify(buildLitePolicy(), null, 2) + "\n",
    "manifest.json": JSON.stringify(buildStalwartManifest({ appName: config.appName }), null, 2) + "\n",
    [APP_MANIFEST_FILE]: JSON.stringify(buildStalwartAppManifest({ version }), null, 2) + "\n",
    "LITE-README.md": brandReadme({ version, commit, locales, buildId })
      ?? buildStalwartReadme({ version, commit, locales, buildId, demoMode: config.demoMode }),
  };
}

// XploreSuite: the bundle's README comes from the brand (xploresuite/lite-readme.md, generated by
// tools/brand_targets/bulwark.py); upstream's describes installing upstream's own release.
function brandReadme({ version, commit, locales, buildId }) {
  const path = join(repoRoot, "xploresuite", "lite-readme.md");
  if (!existsSync(path)) return null;
  const values = { version, commit, buildId, locales: locales.join(", ") };
  return readFileSync(path, "utf8").replace(/\{(version|commit|buildId|locales)\}/g, (_, key) => values[key]);
}

/**
 * The Stalwart target: every HTML file but the entry gets its inline scripts
 * moved into files and the target's policy (moveShellScriptsToFiles), and the
 * boot script the entry puts first into each shell is written. Returns how
 * many pages and script files.
 */
export function moveStalwartShellScripts(outDir, { buildId }) {
  const files = { [STALWART_BOOT_FILE]: buildStalwartBootScript() };
  const entry = join(outDir, "index.html");
  let pages = 0;
  const walk = (dir) => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) {
        if (item.name !== "_next") walk(path);
      } else if (item.name.endsWith(".html") && path !== entry) {
        const moved = moveShellScriptsToFiles(readFileSync(path, "utf8"), { buildId });
        writeFileSync(path, moved.html);
        Object.assign(files, moved.files);
        pages++;
      }
    }
  };
  walk(outDir);
  for (const [name, content] of Object.entries(files)) {
    const path = join(outDir, ...name.split("/"));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  return { pages, files: Object.keys(files).length };
}

/** Put the frame refusal first into each HTML file (withFrameGuard); returns how many. */
export function applyFrameGuard(outDir, options = {}) {
  let pages = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "_next") walk(path);
      } else if (entry.name.endsWith(".html")) {
        writeFileSync(path, withFrameGuard(readFileSync(path, "utf8"), options));
        pages++;
      }
    }
  };
  walk(outDir);
  return pages;
}

/** Add each HTML file's script-hash policy (withScriptHashCsp); returns how many. */
export function applyScriptHashCsp(outDir, options = {}) {
  let pages = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "_next") walk(path);
      } else if (entry.name.endsWith(".html")) {
        writeFileSync(path, withScriptHashCsp(readFileSync(path, "utf8"), options));
        pages++;
      }
    }
  };
  walk(outDir);
  return pages;
}

if (isMainModule(import.meta.url)) {
  try {
    runPostbuild();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
