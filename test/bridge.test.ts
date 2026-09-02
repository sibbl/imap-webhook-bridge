import { describe, expect, it } from 'vitest';
import { Bridge } from '../src/bridge.js';
import { FakeClient, FakeSession, MemorySink, MemoryStore, raw, silentLogger } from './helpers.js';

const options = { account: 'user@example.com', mailbox: 'INBOX', initialSync: 'existing' as const, contentMode: 'full' as const, maxAttachmentBytes: 1000, reconnectMinMs: 1, reconnectMaxMs: 2 };

describe('Bridge', () => {
  it('delivers pending messages in UID order and advances state after each', async () => {
    const controller = new AbortController();
    const session = new FakeSession('10', 4, [raw(3), raw(1), raw(2)]);
    const store = new MemoryStore({ uidValidity: '10', lastUid: 0 });
    const sink = new MemorySink();
    const bridge = new Bridge(new FakeClient([session]), store, sink, silentLogger, options);
    const run = bridge.run(controller.signal);
    while (sink.events.length < 3) await new Promise((resolve) => setImmediate(resolve));
    controller.abort();
    await run;
    expect(sink.events.map((event) => event.uid)).toEqual([1, 2, 3]);
    expect(store.saves.map((state) => state.lastUid)).toEqual([1, 2, 3]);
    expect(session.closed).toBe(true);
  });

  it('defaults a fresh mailbox to new messages only', async () => {
    const controller = new AbortController();
    const session = new FakeSession('10', 8, [raw(1)]);
    const store = new MemoryStore();
    const sink = new MemorySink();
    const bridge = new Bridge(new FakeClient([session]), store, sink, silentLogger, { ...options, initialSync: 'new-only' });
    const run = bridge.run(controller.signal);
    while (session.waits === 0) await new Promise((resolve) => setImmediate(resolve));
    controller.abort(); await run;
    expect(sink.events).toHaveLength(0);
    expect(store.state).toEqual({ uidValidity: '10', lastUid: 7 });
  });

  it('resets cursor when UIDVALIDITY changes', async () => {
    const controller = new AbortController();
    const session = new FakeSession('new', 2, [raw(1)]);
    const store = new MemoryStore({ uidValidity: 'old', lastUid: 99 });
    const sink = new MemorySink();
    const bridge = new Bridge(new FakeClient([session]), store, sink, silentLogger, options);
    const run = bridge.run(controller.signal);
    while (sink.events.length === 0) await new Promise((resolve) => setImmediate(resolve));
    controller.abort(); await run;
    expect(store.saves[0]).toEqual({ uidValidity: 'new', lastUid: 0 });
    expect(store.state).toEqual({ uidValidity: 'new', lastUid: 1 });
  });

  it('does not advance cursor if delivery fails', async () => {
    const controller = new AbortController();
    const first = new FakeSession('10', 2, [raw(1)]);
    const second = new FakeSession('10', 2, [raw(1)]);
    const store = new MemoryStore({ uidValidity: '10', lastUid: 0 });
    const sink = new MemorySink(); sink.failures = 1;
    const bridge = new Bridge(new FakeClient([first, second]), store, sink, silentLogger, options);
    const run = bridge.run(controller.signal);
    while (sink.events.length === 0) await new Promise((resolve) => setImmediate(resolve));
    controller.abort(); await run;
    expect(sink.events[0]?.uid).toBe(1);
    expect(store.saves).toEqual([{ uidValidity: '10', lastUid: 1 }]);
    expect(first.closed).toBe(true);
  });
});
