import { describe, expect, it } from 'vitest';
import { eventId, toMailEvent } from '../src/event.js';

describe('mail event', () => {
  it('creates stable distinct IDs', () => {
    expect(eventId('a', 'INBOX', '1', 7)).toBe(eventId('a', 'INBOX', '1', 7));
    expect(eventId('a', 'INBOX', '1', 7)).not.toBe(eventId('a', 'INBOX', '1', 8));
  });

  it('parses message metadata and attachments', async () => {
    const source = Buffer.from([
      'Message-ID: <abc@example.com>', 'Subject: Hello', 'From: Alice <alice@example.com>', 'To: Bob <bob@example.com>',
      'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=x', '', '--x', 'Content-Type: text/plain', '', 'Hello world',
      '--x', 'Content-Type: text/plain; name=a.txt', 'Content-Disposition: attachment; filename=a.txt', '', 'attachment', '--x--', '',
    ].join('\r\n'));
    const event = await toMailEvent({ uid: 4, source, internalDate: new Date('2026-01-01Z') }, { account: 'a', mailbox: 'INBOX', uidValidity: '9', maxAttachmentBytes: 100 });
    expect(event).toMatchObject({ uid: 4, subject: 'Hello', text: 'Hello world', messageId: '<abc@example.com>' });
    expect(event.from[0]).toEqual({ name: 'Alice', address: 'alice@example.com' });
    expect(event.attachments[0]).toMatchObject({ filename: 'a.txt', contentBase64: Buffer.from('attachment').toString('base64') });
  });

  it('omits oversized attachment content', async () => {
    const source = Buffer.from(['Content-Type: application/octet-stream', 'Content-Disposition: attachment; filename=x.bin', '', '12345'].join('\r\n'));
    const event = await toMailEvent({ uid: 1, source }, { account: 'a', mailbox: 'I', uidValidity: '1', maxAttachmentBytes: 2 });
    expect(event.attachments[0]).toMatchObject({ omitted: true });
    expect(event.attachments[0]).not.toHaveProperty('contentBase64');
  });
});
