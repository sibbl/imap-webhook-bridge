import { createHmac } from 'node:crypto';
import type { EventSink, MailEvent } from './types.js';

export interface WebhookOptions {
  url: string;
  bearerToken?: string;
  signingSecret?: string;
  maxAttempts: number;
  timeoutMs: number;
  fetch?: typeof globalThis.fetch;
  sleep?: (milliseconds: number) => Promise<void>;
}

export function signature(secret: string, timestamp: string, body: string): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

export class WebhookSink implements EventSink {
  private readonly fetch: typeof globalThis.fetch;
  private readonly sleep: (milliseconds: number) => Promise<void>;

  constructor(private readonly options: WebhookOptions) {
    this.fetch = options.fetch ?? globalThis.fetch;
    this.sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  }

  async deliver(event: MailEvent): Promise<void> {
    const body = JSON.stringify(event);
    let lastError: unknown;
    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt += 1) {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const headers: Record<string, string> = {
        'content-type': 'application/json',
        'user-agent': 'imap-webhook-bridge/0.1',
        'idempotency-key': event.id,
        'x-imap-webhook-id': event.id,
      };
      if (this.options.bearerToken) headers.authorization = `Bearer ${this.options.bearerToken}`;
      if (this.options.signingSecret) {
        headers['x-imap-webhook-timestamp'] = timestamp;
        headers['x-imap-webhook-signature-256'] = signature(this.options.signingSecret, timestamp, body);
      }
      try {
        const response = await this.fetch(this.options.url, {
          method: 'POST', headers, body, signal: AbortSignal.timeout(this.options.timeoutMs),
        });
        if (response.ok) return;
        const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
        const responseBody = await response.text();
        lastError = new Error(`Webhook returned ${response.status}: ${responseBody.slice(0, 500)}`);
        if (!retryable) throw lastError;
      } catch (error) {
        lastError = error;
        if (error === lastError && error instanceof Error && error.message.startsWith('Webhook returned 4')) throw error;
      }
      if (attempt < this.options.maxAttempts) await this.sleep(Math.min(1000 * 2 ** (attempt - 1), 30_000));
    }
    throw lastError instanceof Error ? lastError : new Error('Webhook delivery failed');
  }
}
