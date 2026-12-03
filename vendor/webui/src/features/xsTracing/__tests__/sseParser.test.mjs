/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// node --test vendor/webui/src/features/xs*/__tests__/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSseParser, SseLineTooLongError } from '../sseParser.ts';

function collect(chunks, options) {
  const messages = [];
  const comments = [];
  const parser = createSseParser((m) => messages.push(m), { onComment: (c) => comments.push(c), ...options });
  for (const chunk of chunks) parser.push(chunk);
  parser.end();
  return { messages, comments };
}

test('parses named events with JSON data', () => {
  const { messages } = collect(['event: trace\ndata: {"id":1}\n\nevent: lagged\ndata: {"dropped":3}\n\n']);
  assert.deepEqual(messages, [
    { event: 'trace', data: '{"id":1}', lastEventId: null },
    { event: 'lagged', data: '{"dropped":3}', lastEventId: null },
  ]);
});

test('defaults the event name to "message" and joins multi-line data with LF', () => {
  const { messages } = collect(['data: a\ndata: b\ndata\n\n']);
  assert.deepEqual(messages, [{ event: 'message', data: 'a\nb\n', lastEventId: null }]);
});

test('handles chunks split anywhere, including inside CRLF', () => {
  const text = 'event: trace\r\ndata: {"x":1}\r\n\r\nevent: end\r\ndata: {"reason":"max-duration"}\r\n\r\n';
  for (let size = 1; size <= 7; size++) {
    const chunks = [];
    for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
    const { messages } = collect(chunks);
    assert.deepEqual(
      messages.map((m) => [m.event, m.data]),
      [
        ['trace', '{"x":1}'],
        ['end', '{"reason":"max-duration"}'],
      ],
      `chunk size ${size}`,
    );
  }
});

test('accepts bare CR line endings', () => {
  const { messages } = collect(['event: a\rdata: 1\r\r']);
  assert.deepEqual(messages, [{ event: 'a', data: '1', lastEventId: null }]);
});

test('reports keepalive comments and does not dispatch them', () => {
  const { messages, comments } = collect([': keepalive\n\n']);
  assert.deepEqual(messages, []);
  assert.deepEqual(comments, ['keepalive']);
});

test('strips a leading BOM and only one space after the colon', () => {
  const { messages } = collect(['﻿data:  two spaces\n\n']);
  assert.equal(messages[0].data, ' two spaces');
});

test('keeps the last event id and ignores ids with NUL', () => {
  const { messages } = collect(['id: 7\ndata: a\n\nid: x\0y\ndata: b\n\n']);
  assert.deepEqual(
    messages.map((m) => m.lastEventId),
    ['7', '7'],
  );
});

test('event without data is not dispatched and does not leak its name', () => {
  const { messages } = collect(['event: lonely\n\ndata: next\n\n']);
  assert.deepEqual(messages, [{ event: 'message', data: 'next', lastEventId: null }]);
});

test('discards an unterminated message at end of stream', () => {
  const { messages } = collect(['event: trace\ndata: {"id":1}\n']);
  assert.deepEqual(messages, []);
});

test('ignores retry and unknown fields', () => {
  const { messages } = collect(['retry: 1000\nfoo: bar\ndata: x\n\n']);
  assert.deepEqual(messages, [{ event: 'message', data: 'x', lastEventId: null }]);
});

test('throws on an overlong line', () => {
  const parser = createSseParser(() => {}, { maxLineLength: 10 });
  assert.throws(() => parser.push('data: 0123456789abcdef'), SseLineTooLongError);
});
