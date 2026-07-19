import type { Logger } from 'pino';
import type { BridgeState, EventSink, MailboxClient, MailboxSession, MailEvent, RawMessage, StateStore } from '../src/types.js';

export const silentLogger = {
  info() {}, warn() {}, error() {}, debug() {}, fatal() {}, trace() {}, child() { return this; },
} as unknown as Logger;

export class MemoryStore implements StateStore {
  saves: BridgeState[] = [];
  constructor(public state: BridgeState | null = null) {}
  async load() { return this.state; }
  async save(state: BridgeState) { this.state = state; this.saves.push(state); }
}

export class MemorySink implements EventSink {
  events: MailEvent[] = [];
  failures = 0;
  async deliver(event: MailEvent) {
    if (this.failures-- > 0) throw new Error('sink unavailable');
    this.events.push(event);
  }
}

export class FakeSession implements MailboxSession {
  closed = false;
  waits = 0;
  constructor(
    readonly uidValidity: string,
    readonly uidNext: number,
    readonly messages: RawMessage[],
  ) {}
  async searchUids(fromUid: number) { return this.messages.map((message) => message.uid).filter((uid) => uid >= fromUid); }
  async fetch(uid: number) {
    const message = this.messages.find((candidate) => candidate.uid === uid);
    if (!message) throw new Error('not found');
    return message;
  }
  async waitForChange(signal: AbortSignal) {
    this.waits += 1;
    await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
  }
  async close() { this.closed = true; }
}

export class FakeClient implements MailboxClient {
  opens = 0;
  constructor(private readonly sessions: Array<MailboxSession | Error>) {}
  async open() {
    const result = this.sessions[Math.min(this.opens++, this.sessions.length - 1)];
    if (!result) throw new Error('no session');
    if (result instanceof Error) throw result;
    return result;
  }
}

export function raw(uid: number, subject = `Message ${uid}`): RawMessage {
  return {
    uid,
    internalDate: new Date('2026-07-19T09:00:00Z'),
    source: Buffer.from([
      `Message-ID: <${uid}@example.com>`,
      `Subject: ${subject}`,
      'From: Alice <alice@example.com>',
      'To: Bob <bob@example.com>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      `Body ${uid}`,
    ].join('\r\n')),
  };
}
