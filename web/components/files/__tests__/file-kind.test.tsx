import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fileKind, fileKindClass, getFileIconByName } from '../file-icons';
import { attachmentIcon } from '@/components/email/attachment-chips';

// One table for a file's colour: the Files list, the file picker and the mail attachment chips.

const colourOf = (name: string) => {
  const { container } = render(<>{getFileIconByName(name, 'sm')}</>);
  return [...container.querySelector('svg')!.classList].find((c) => c.startsWith('xs-ftype-'));
};

describe('fileKind', () => {
  it('puts plain text, tables as text and code in the text colour, not the link colour', () => {
    for (const name of ['notes.txt', 'README.md', 'export.csv', 'export.tsv', 'server.log', 'config.yaml', 'data.json', 'main.py', 'Dockerfile']) {
      expect(fileKind(name), name).toBe('text');
      expect(colourOf(name), name).toBe('xs-ftype-text');
    }
  });

  it('puts presentations in the slides colour', () => {
    for (const name of ['deck.pptx', 'old.ppt', 'talk.odp', 'keynote.key']) {
      expect(fileKind(name), name).toBe('slides');
      expect(colourOf(name), name).toBe('xs-ftype-slides');
    }
  });

  it('keeps word-processor documents in the document colour', () => {
    for (const name of ['letter.docx', 'old.doc', 'draft.odt', 'memo.rtf']) expect(fileKind(name), name).toBe('doc');
  });

  it('takes the type first, the extension when the type says nothing', () => {
    expect(fileKind('deck', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('slides');
    expect(fileKind('sheet', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('sheet');
    expect(fileKind('letter', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('doc');
    expect(fileKind('talk', 'application/vnd.oasis.opendocument.presentation')).toBe('slides');
    expect(fileKind('table', 'text/csv')).toBe('text');
    expect(fileKind('memo', 'text/rtf')).toBe('doc');
    expect(fileKind('deck.pptx', 'application/octet-stream')).toBe('slides');
    expect(fileKind('notes.txt', '')).toBe('text');
    expect(fileKind('message.eml', 'message/rfc822')).toBe('other');
    expect(fileKind('model.stl')).toBe('other');
  });

  it('keeps calendar invites and contact cards out of text', () => {
    for (const type of ['text/calendar', 'text/calendar; method=REQUEST', 'text/x-vcalendar', 'text/vcard', 'text/x-vcard', 'text/directory']) {
      expect(fileKind('invite', type)).toBe('other');
    }
    expect(fileKind('invite.ics', 'text/calendar')).toBe('other');
    expect(fileKind('invite.ics')).toBe('other');
    expect(fileKind('card.vcf', 'text/vcard')).toBe('other');
    expect(fileKind('card.vcf')).toBe('other');
    expect(fileKind('notes', 'text/plain')).toBe('text');
  });

  it('names the library class for a kind', () => {
    expect(fileKindClass('slides')).toBe('xs-ftype-slides');
  });
});

describe('the attachment chips use the same table', () => {
  it('colours a file as the Files list does', () => {
    for (const name of ['notes.txt', 'export.csv', 'deck.pptx', 'letter.docx', 'scan.pdf', 'photo.jpg', 'sheet.xlsx', 'photos.zip', 'model.stl']) {
      expect(attachmentIcon('application/octet-stream', name).className, name).toBe(colourOf(name));
    }
  });

  it('gives text and slides their own badge colour', () => {
    expect(attachmentIcon('text/plain', 'notes.txt').badge).toBe('xs-ftype-text');
    expect(attachmentIcon('application/vnd.ms-powerpoint', 'old.ppt').badge).toBe('xs-ftype-slides');
  });
});
