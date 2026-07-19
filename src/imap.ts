import { ImapFlow } from 'imapflow';
import type { MailboxClient, MailboxSession, RawMessage } from './types.js';

export interface ImapOptions {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  mailbox: string;
}

export class ImapFlowClient implements MailboxClient {
  constructor(private readonly options: ImapOptions) {}

  async open(signal: AbortSignal): Promise<MailboxSession> {
    const client = new ImapFlow({
      host: this.options.host,
      port: this.options.port,
      secure: this.options.secure,
      auth: { user: this.options.user, pass: this.options.password },
      logger: false,
      maxIdleTime: 10 * 60 * 1000,
    });
    const abort = () => client.close();
    signal.addEventListener('abort', abort, { once: true });
    await client.connect();
    const lock = await client.getMailboxLock(this.options.mailbox, { readOnly: true });
    const mailbox = client.mailbox;
    if (!mailbox) throw new Error(`Could not open mailbox ${this.options.mailbox}`);
    let changed: (() => void) | undefined;
    const onExists = () => changed?.();
    const onClose = () => changed?.();
    client.on('exists', onExists);
    client.on('close', onClose);

    return {
      uidValidity: mailbox.uidValidity.toString(),
      uidNext: Number(mailbox.uidNext),
      async searchUids(fromUid: number): Promise<number[]> {
        const result = await client.search({ uid: `${fromUid}:*` }, { uid: true });
        return result === false ? [] : result.filter((uid) => uid >= fromUid);
      },
      async fetch(uid: number): Promise<RawMessage> {
        const message = await client.fetchOne(uid, { uid: true, source: true, internalDate: true }, { uid: true });
        if (!message || !message.source) throw new Error(`Message UID ${uid} disappeared before fetch`);
        return {
          uid,
          source: message.source,
          ...(message.internalDate ? { internalDate: new Date(message.internalDate) } : {}),
        };
      },
      async waitForChange(waitSignal: AbortSignal): Promise<void> {
        if (!client.usable) throw new Error('IMAP connection closed');
        await new Promise<void>((resolve, reject) => {
          const done = () => { changed = undefined; waitSignal.removeEventListener('abort', done); resolve(); };
          changed = done;
          waitSignal.addEventListener('abort', done, { once: true });
          // Start IDLE immediately. ImapFlow's automatic IDLE waits for an
          // inactivity timer, which can miss the notification window on some
          // servers. A subsequent command ends the active IDLE cleanly.
          void client.idle().catch((error: unknown) => {
            changed = undefined;
            waitSignal.removeEventListener('abort', done);
            reject(error instanceof Error ? error : new Error(String(error)));
          });
        });
      },
      async close(): Promise<void> {
        changed?.();
        client.off('exists', onExists);
        client.off('close', onClose);
        signal.removeEventListener('abort', abort);
        lock.release();
        if (client.usable) await client.logout(); else client.close();
      },
    };
  }
}
