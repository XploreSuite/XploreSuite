// SPDX-License-Identifier: AGPL-3.0-only
// Brotli-decompress stdin to stdout with Node's zlib, for tests/license-check.sh on hosts without
// the brotli command line tool (the bundles carry .br copies since tools/bundle-finish.mjs).
'use strict';
const zlib = require('zlib');
process.stdin.pipe(zlib.createBrotliDecompress()).on('error', (e) => {
  process.stderr.write(`unbrotli: ${e.message}\n`);
  process.exit(1);
}).pipe(process.stdout);
