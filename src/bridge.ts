import type { Logger } from 'pino';
import { toMailEvent } from './event.js';
import type { BridgeState, ContentMode, EventSink, MailboxClient, MailboxSession, StateStore } from './types.js';

export interface BridgeOptions {
  account: string;
  mailbox: string;
  initialSync: 'new-only' | 'existing';
  contentMode: ContentMode;
  maxAttachmentBytes: number;
  reconnectMinMs?: number;
  reconnectMaxMs?: number;
}

export class Bridge {
  constructor(
    private readonly client: MailboxClient,
    private readonly store: StateStore,
    private readonly sink: EventSink,
    private readonly logger: Logger,
    private readonly options: BridgeOptions,
  ) {}

  async run(signal: AbortSignal): Promise<void> {
    let delay = this.options.reconnectMinMs ?? 1_000;
    while (!signal.aborted) {
      try {
        const session = await this.client.open(signal);
        try {
          await this.consume(session, signal);
          delay = this.options.reconnectMinMs ?? 1_000;
        } finally {
          await session.close();
        }
      } catch (error) {
        if (signal.aborted) return;
        this.logger.warn({ err: error, reconnectInMs: delay }, 'IMAP session failed');
        await this.wait(delay, signal);
        delay = Math.min(delay * 2, this.options.reconnectMaxMs ?? 60_000);
      }
    }
  }

  private async consume(session: MailboxSession, signal: AbortSignal): Promise<void> {
    let state = await this.store.load();
    if (!state || state.uidValidity !== session.uidValidity) {
      state = {
        uidValidity: session.uidValidity,
        lastUid: this.options.initialSync === 'new-only' ? Math.max(0, session.uidNext - 1) : 0,
      };
      await this.store.save(state);
      this.logger.info({ state }, 'Initialized mailbox cursor');
    }
    while (!signal.aborted) {
      state = await this.drain(session, state);
      await session.waitForChange(signal);
    }
  }

  private async drain(session: MailboxSession, state: BridgeState): Promise<BridgeState> {
    const uids = (await session.searchUids(state.lastUid + 1))
      .filter((uid) => uid > state.lastUid)
      .sort((left, right) => left - right);
    for (const uid of uids) {
      const message = await session.fetch(uid);
      const event = await toMailEvent(message, {
        account: this.options.account,
        mailbox: this.options.mailbox,
        uidValidity: state.uidValidity,
        contentMode: this.options.contentMode,
        maxAttachmentBytes: this.options.maxAttachmentBytes,
      });
      await this.sink.deliver(event);
      state = { ...state, lastUid: uid };
      await this.store.save(state);
      this.logger.info({ uid, eventId: event.id }, 'Delivered mail event');
    }
    return state;
  }

  private async wait(milliseconds: number, signal: AbortSignal): Promise<void> {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, milliseconds);
      signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
    });
  }
}
