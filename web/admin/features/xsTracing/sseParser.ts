/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Incremental Server-Sent Events parser (the "event stream interpretation" of the HTML
// standard), for streams read with fetch(): EventSource cannot send an Authorization header.
// Feed it decoded text in chunks of any size; it reports each complete message. Pure; unit tested.

export interface SseMessage {
  /** The `event:` field, or "message" when the message had none. */
  event: string;
  /** The `data:` lines joined with "\n". */
  data: string;
  /** The last `id:` seen on the stream so far, or null. */
  lastEventId: string | null;
}

export interface SseParser {
  push(chunk: string): void;
  /** End of stream: an unterminated message is discarded, as the standard requires. */
  end(): void;
}

export interface SseParserOptions {
  onComment?: (text: string) => void;
  /** Longest line accepted before the stream is treated as broken (default 4 MiB). */
  maxLineLength?: number;
}

export class SseLineTooLongError extends Error {
  constructor(limit: number) {
    super(`Event stream line longer than ${limit} characters`);
    this.name = 'SseLineTooLongError';
  }
}

const LF = 10;
const CR = 13;

export function createSseParser(onMessage: (message: SseMessage) => void, options: SseParserOptions = {}): SseParser {
  const maxLine = options.maxLineLength ?? 4 * 1024 * 1024;
  let partial = '';
  let data: string[] = [];
  let eventType = '';
  let lastEventId: string | null = null;
  let atStart = true;
  let skipLeadingLf = false;

  const dispatch = () => {
    if (data.length === 0) {
      eventType = '';
      return;
    }
    const message: SseMessage = { event: eventType || 'message', data: data.join('\n'), lastEventId };
    data = [];
    eventType = '';
    onMessage(message);
  };

  const processLine = (line: string) => {
    if (line.length === 0) {
      dispatch();
      return;
    }
    if (line.charCodeAt(0) === 58 /* ':' */) {
      options.onComment?.(line.slice(1).replace(/^ /, ''));
      return;
    }
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.charCodeAt(0) === 32 /* ' ' */) value = value.slice(1);
    switch (field) {
      case 'data':
        data.push(value);
        break;
      case 'event':
        eventType = value;
        break;
      case 'id':
        if (!value.includes('\0')) lastEventId = value;
        break;
      default:
        // "retry" and unknown fields are ignored: reconnection is handled by the caller
        break;
    }
  };

  return {
    push(chunk) {
      if (chunk.length === 0) return;
      let text = chunk;
      if (atStart) {
        atStart = false;
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      }
      let i = 0;
      if (skipLeadingLf && text.charCodeAt(0) === LF) i = 1;
      skipLeadingLf = false;
      let start = i;
      for (; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c !== LF && c !== CR) continue;
        const line = partial + text.slice(start, i);
        partial = '';
        processLine(line);
        if (c === CR) {
          if (i + 1 < text.length) {
            if (text.charCodeAt(i + 1) === LF) i++;
          } else {
            skipLeadingLf = true;
          }
        }
        start = i + 1;
      }
      partial += text.slice(start);
      if (partial.length > maxLine) {
        partial = '';
        throw new SseLineTooLongError(maxLine);
      }
    },
    end() {
      partial = '';
      data = [];
      eventType = '';
    },
  };
}
