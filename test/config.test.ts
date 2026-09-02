import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const required = {
  IMAP_HOST: 'imap.example.com', IMAP_USER: 'user', IMAP_PASSWORD: 'secret', WEBHOOK_URL: 'https://hooks.example.com/mail',
};

describe('loadConfig', () => {
  it('loads secure defaults', () => {
    const config = loadConfig(required);
    expect(config.imap).toMatchObject({ port: 993, secure: true, mailbox: 'INBOX' });
    expect(config.initialSync).toBe('new-only');
    expect(config.contentMode).toBe('full');
    expect(config.webhook.maxAttempts).toBe(5);
  });

  it('accepts explicit options and secrets', () => {
    const config = loadConfig({ ...required, IMAP_SECURE: 'false', IMAP_PORT: '143', INITIAL_SYNC: 'existing', CONTENT_MODE: 'plain', WEBHOOK_BEARER_TOKEN: 'token', WEBHOOK_SIGNING_SECRET: '1234567890123456' });
    expect(config.imap.secure).toBe(false);
    expect(config.contentMode).toBe('plain');
    expect(config.webhook).toMatchObject({ bearerToken: 'token', signingSecret: '1234567890123456' });
  });

  it('rejects invalid booleans', () => {
    expect(() => loadConfig({ ...required, IMAP_SECURE: 'yes' })).toThrow();
  });

  it('rejects invalid content modes', () => {
    expect(() => loadConfig({ ...required, CONTENT_MODE: 'html-only' })).toThrow();
  });
});
