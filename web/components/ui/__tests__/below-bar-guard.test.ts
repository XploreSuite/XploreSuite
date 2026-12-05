import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The shared top bar is fixed over everything at the top (height --xs-bar-h, html.xs-has-bar). A
// `fixed inset-0` layer ignores the body's padding for it and starts under the bar, so a full-screen
// pane's first row (its title, Send, Close) is covered. Such a pane says xs-below-bar
// (app/globals.css), with a variant where it is full screen only on a phone. A layer that may start
// under the bar is named here with the reason: scrims behind a centred dialog (the dialog itself is
// clear of the bar), and layers meant to sit under everything. A new `fixed inset-0` has to choose.
const UNDER_THE_BAR: Record<string, string> = {
  'components/account-archive-prompt.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/ui/dialog.tsx::items-center justify-center': 'scrim behind a centred dialog',
  'components/settings/spam-siege-game.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/global-search/global-search-palette.tsx::bg-scrim': 'scrim; the palette sits at 12vh, clear of the bar',
  'components/calendar/recurrence-scope-dialog.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/pro/pro-interface-redirect.tsx::data-pro-takeover': "desktop only: the Pro interface's loading skeleton, replaced by the Pro shell",
  'components/plugins/plugin-consent-dialog.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/plugins/plugin-connect-dialog.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/plugins/plugin-dialog-host.tsx::z-[100000]"': "the plugin dialog's backdrop (its dialog is centred)",
  'components/plugins/plugin-dialog-host.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/layout/mailbox-share-dialog.tsx::items-center justify-center': 'scrim behind a centred dialog',
  'components/file-drop/file-drop-host.tsx::bg-background/85': 'the drop target: a see-through layer with its message centred',
  'components/contacts/directory-picker-dialog.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/protocol/protocol-account-picker.tsx::items-center justify-center': 'scrim behind a centred dialog',
  'components/files/file-picker-dialog.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/tour/tour-overlay.tsx::z-[9998]': "the tour's spotlight layer: dims the whole page, the bar included",
  'components/files/files-app.tsx::bg-scrim': 'scrim behind a centred dialog',
  'components/app-lock/lock-screen.tsx::z-[100001]': 'the lock screen',
  'components/email/email-viewer.tsx::"fixed inset-0 sm:hidden"': "the phone More sheet's scrim (the line after its xs-scrim class)",
  'components/email/phishing-report-host.tsx::xs-scrim': 'scrim behind a centred dialog',
  'components/email/mv-compose-window.tsx::xs-scrim': "Mountain View's compose scrim",
  'components/email/external-recipient-confirm.tsx::xs-scrim': 'scrim behind a centred dialog',
  'components/session/session-timeout-dialog.tsx::bg-scrim': 'scrim behind a centred dialog',
};

const ROOT = path.resolve(__dirname, '../../..');

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sources(full, out);
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

/** Every line that makes a layer `fixed inset-0` (code, not a comment). */
function fixedLayers(): { file: string; line: string }[] {
  const found: { file: string; line: string }[] = [];
  for (const full of sources(path.join(ROOT, 'components'))) {
    const file = path.relative(ROOT, full).split(path.sep).join('/');
    for (const line of readFileSync(full, 'utf8').split('\n')) {
      const code = line.trim();
      if (code.startsWith('//') || code.startsWith('*') || code.startsWith('{/*')) continue;
      if (/(^|["'`\s])fixed inset-0\b/.test(code)) found.push({ file, line: code });
    }
  }
  return found;
}

describe('full-screen fixed layers and the shared bar', () => {
  const layers = fixedLayers();

  it('finds the layers it guards', () => {
    expect(layers.length).toBeGreaterThan(20);
  });

  it('every fixed inset-0 layer starts below the bar or says why it may not', () => {
    const unexplained = layers
      .filter(({ line }) => !/\b(max-sm:|max-desk:)?xs-below-bar\b/.test(line))
      .filter(({ file, line }) => !Object.keys(UNDER_THE_BAR).some((key) => {
        const [f, marker] = key.split('::');
        return f === file && line.includes(marker);
      }))
      .map(({ file, line }) => `${file}: ${line}`);
    expect(unexplained).toEqual([]);
  });

  it('names no layer that no longer exists', () => {
    const stale = Object.keys(UNDER_THE_BAR).filter((key) => {
      const [f, marker] = key.split('::');
      return !layers.some(({ file, line }) => file === f && line.includes(marker));
    });
    expect(stale).toEqual([]);
  });

  it('the phone full-screen panes say xs-below-bar', () => {
    const panes = [
      'components/notifications/notification-center.tsx',
      'components/ui/drawer.tsx',
      'components/command-palette/command-palette.tsx',
      'components/files/preview-shell.tsx',
      'components/files/wopi-editor.tsx',
      'components/calendar/event-modal.tsx',
      'components/calendar/calendar-app.tsx',
      'components/settings/delegates/delegate-dialog.tsx',
      'components/email/email-composer.tsx',
      'components/mail/mail-app.tsx',
    ];
    for (const file of panes) {
      expect(layers.filter((l) => l.file === file).length, `${file} has a fixed inset-0 layer`).toBeGreaterThan(0);
      for (const { line } of layers.filter((l) => l.file === file)) expect(line, file).toMatch(/xs-below-bar/);
    }
    // mail's reading pane is fixed only on a phone (max-desk:fixed max-desk:inset-0): its own line.
    expect(readFileSync(path.join(ROOT, 'components/mail/mail-app.tsx'), 'utf8')).toContain('"max-desk:xs-below-bar"');
  });
});
