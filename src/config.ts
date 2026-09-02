import { z } from 'zod';

const bool = z.string().default('true').transform((value, context) => {
  if (value === 'true') return true;
  if (value === 'false') return false;
  context.addIssue({ code: z.ZodIssueCode.custom, message: 'must be true or false' });
  return z.NEVER;
});

const schema = z.object({
  IMAP_HOST: z.string().min(1),
  IMAP_PORT: z.coerce.number().int().min(1).max(65535).default(993),
  IMAP_SECURE: bool,
  IMAP_USER: z.string().min(1),
  IMAP_PASSWORD: z.string().min(1),
  IMAP_MAILBOX: z.string().min(1).default('INBOX'),
  WEBHOOK_URL: z.string().url(),
  WEBHOOK_BEARER_TOKEN: z.string().optional(),
  WEBHOOK_SIGNING_SECRET: z.string().min(16).optional(),
  INITIAL_SYNC: z.enum(['new-only', 'existing']).default('new-only'),
  STATE_PATH: z.string().default('./data/state.json'),
  CONTENT_MODE: z.enum(['full', 'plain']).default('full'),
  MAX_ATTACHMENT_BYTES: z.coerce.number().int().nonnegative().default(10 * 1024 * 1024),
  WEBHOOK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  WEBHOOK_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LOG_LEVEL: z.string().default('info'),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(environment: NodeJS.ProcessEnv = process.env) {
  const value = schema.parse(environment);
  return {
    imap: {
      host: value.IMAP_HOST,
      port: value.IMAP_PORT,
      secure: value.IMAP_SECURE,
      user: value.IMAP_USER,
      password: value.IMAP_PASSWORD,
      mailbox: value.IMAP_MAILBOX,
    },
    webhook: {
      url: value.WEBHOOK_URL,
      ...(value.WEBHOOK_BEARER_TOKEN ? { bearerToken: value.WEBHOOK_BEARER_TOKEN } : {}),
      ...(value.WEBHOOK_SIGNING_SECRET ? { signingSecret: value.WEBHOOK_SIGNING_SECRET } : {}),
      maxAttempts: value.WEBHOOK_MAX_ATTEMPTS,
      timeoutMs: value.WEBHOOK_TIMEOUT_MS,
    },
    initialSync: value.INITIAL_SYNC,
    statePath: value.STATE_PATH,
    contentMode: value.CONTENT_MODE,
    maxAttachmentBytes: value.MAX_ATTACHMENT_BYTES,
    healthPort: value.HEALTH_PORT,
    logLevel: value.LOG_LEVEL,
  };
}
