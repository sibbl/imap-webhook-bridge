import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { signature, WebhookSink } from '../src/webhook.js';
import type { MailEvent } from '../src/types.js';

const event = { id: 'event-1' } as MailEvent;

describe('WebhookSink', () => {
  it('signs a timestamp and body', () => {
    const expected = createHmac('sha256', 'secret').update('12.body').digest('hex');
    expect(signature('secret', '12', 'body')).toBe(`sha256=${expected}`);
  });

  it('sends auth, signature, and idempotency headers', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    await new WebhookSink({ url: 'https://example.com', bearerToken: 'bearer', signingSecret: 'secret', maxAttempts: 1, timeoutMs: 1000, fetch }).deliver(event);
    const init = fetch.mock.calls[0]?.[1];
    expect(init?.headers).toMatchObject({ authorization: 'Bearer bearer', 'idempotency-key': 'event-1', 'x-imap-webhook-id': 'event-1' });
    expect(init?.headers).toHaveProperty('x-imap-webhook-signature-256');
  });

  it('retries transient responses', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('', { status: 200 }));
    const sleep = vi.fn(async () => {});
    await new WebhookSink({ url: 'https://example.com', maxAttempts: 2, timeoutMs: 1000, fetch, sleep }).deliver(event);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it('does not retry permanent client errors', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response('bad', { status: 400 }));
    await expect(new WebhookSink({ url: 'https://example.com', maxAttempts: 3, timeoutMs: 1000, fetch }).deliver(event)).rejects.toThrow('400');
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('fails after retry exhaustion', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error('network'));
    await expect(new WebhookSink({ url: 'https://example.com', maxAttempts: 2, timeoutMs: 1000, fetch, sleep: async () => {} }).deliver(event)).rejects.toThrow('network');
  });
});
