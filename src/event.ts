import { createHash } from 'node:crypto';
import { simpleParser } from 'mailparser';
import type { AddressObject } from 'mailparser';
import type { ContentMode, MailEvent, RawMessage } from './types.js';

function addresses(value: AddressObject | AddressObject[] | undefined) {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).flatMap((entry) =>
    entry.value.map((address) => ({ name: address.name ?? '', address: address.address ?? '' })),
  );
}

export function eventId(account: string, mailbox: string, uidValidity: string, uid: number): string {
  return createHash('sha256').update(`${account}\0${mailbox}\0${uidValidity}\0${uid}`).digest('hex');
}

export async function toMailEvent(
  message: RawMessage,
  context: {
    account: string;
    mailbox: string;
    uidValidity: string;
    contentMode: ContentMode;
    maxAttachmentBytes: number;
  },
): Promise<MailEvent> {
  const parsed = await simpleParser(message.source);
  const headers: Record<string, string> = {};
  for (const line of parsed.headerLines) headers[line.key] = line.line.slice(line.line.indexOf(':') + 1).trim();

  return {
    specVersion: '1.0',
    type: 'email.received',
    id: eventId(context.account, context.mailbox, context.uidValidity, message.uid),
    occurredAt: (message.internalDate ?? new Date()).toISOString(),
    account: context.account,
    mailbox: context.mailbox,
    uidValidity: context.uidValidity,
    uid: message.uid,
    messageId: parsed.messageId ?? null,
    subject: parsed.subject ?? null,
    from: addresses(parsed.from),
    to: addresses(parsed.to),
    cc: addresses(parsed.cc),
    text: parsed.text || null,
    html: context.contentMode === 'full' && typeof parsed.html === 'string' ? parsed.html : null,
    headers,
    attachments: parsed.attachments.map((attachment) => {
      const base = { filename: attachment.filename ?? null, contentType: attachment.contentType, size: attachment.size };
      return attachment.size <= context.maxAttachmentBytes
        ? { ...base, contentBase64: attachment.content.toString('base64') }
        : { ...base, omitted: true as const };
    }),
  };
}
