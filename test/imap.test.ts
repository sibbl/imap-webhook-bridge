import { describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => {
  class MockImapFlow {
    usable = true;
    mailbox = { uidValidity: 77n, uidNext: 5n };
    listeners = new Map<string, Set<(...arguments_: unknown[]) => void>>();
    connect = vi.fn(async () => {});
    close = vi.fn(() => { this.usable = false; this.emit('close'); });
    logout = vi.fn(async () => { this.usable = false; });
    release = vi.fn();
    getMailboxLock = vi.fn(async () => ({ release: this.release }));
    search = vi.fn(async () => [2, 3, 4]);
    idle = vi.fn(async () => true);
    fetchOne = vi.fn(async (): Promise<{ source: Buffer; internalDate: string } | false> => ({
      source: Buffer.from('Subject: test\r\n\r\nbody'), internalDate: '2026-07-19T09:00:00Z',
    }));
    constructor(readonly options: unknown) { instances.push(this); }
    on(name: string, handler: (...arguments_: unknown[]) => void) {
      const handlers = this.listeners.get(name) ?? new Set(); handlers.add(handler); this.listeners.set(name, handlers); return this;
    }
    off(name: string, handler: (...arguments_: unknown[]) => void) { this.listeners.get(name)?.delete(handler); return this; }
    emit(name: string, ...arguments_: unknown[]) { for (const handler of this.listeners.get(name) ?? []) handler(...arguments_); }
  }
  const instances: MockImapFlow[] = [];
  return { MockImapFlow, instances };
});

vi.mock('imapflow', () => ({ ImapFlow: mocked.MockImapFlow }));

import { ImapFlowClient } from '../src/imap.js';

describe('ImapFlowClient', () => {
  it('opens read-only, searches and fetches by UID, then logs out', async () => {
    const controller = new AbortController();
    const session = await new ImapFlowClient({ host: 'imap.example.com', port: 993, secure: true, user: 'u', password: 'p', mailbox: 'Agent' }).open(controller.signal);
    const client = mocked.instances.at(-1);
    expect(client?.getMailboxLock).toHaveBeenCalledWith('Agent', { readOnly: true });
    expect(session.uidValidity).toBe('77');
    expect(session.uidNext).toBe(5);
    await expect(session.searchUids(3)).resolves.toEqual([3, 4]);
    const message = await session.fetch(4);
    expect(message).toMatchObject({ uid: 4, internalDate: new Date('2026-07-19T09:00:00Z') });
    expect(client?.fetchOne).toHaveBeenCalledWith(4, expect.anything(), { uid: true });
    await session.close();
    expect(client?.release).toHaveBeenCalledOnce();
    expect(client?.logout).toHaveBeenCalledOnce();
  });

  it('wakes on EXISTS and closes immediately when aborted', async () => {
    const controller = new AbortController();
    const session = await new ImapFlowClient({ host: 'h', port: 993, secure: true, user: 'u', password: 'p', mailbox: 'I' }).open(controller.signal);
    const client = mocked.instances.at(-1);
    const waiting = session.waitForChange(controller.signal);
    expect(client?.idle).toHaveBeenCalledOnce();
    client?.emit('exists', { count: 1 });
    await waiting;
    controller.abort();
    expect(client?.close).toHaveBeenCalled();
    await session.close();
  });

  it('reports disappeared messages', async () => {
    const session = await new ImapFlowClient({ host: 'h', port: 993, secure: true, user: 'u', password: 'p', mailbox: 'I' }).open(new AbortController().signal);
    const client = mocked.instances.at(-1);
    client?.fetchOne.mockResolvedValueOnce(false);
    await expect(session.fetch(99)).rejects.toThrow('disappeared');
    await session.close();
  });
});
