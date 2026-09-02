# IMAP Webhook Bridge

[![CI](https://github.com/sibbl/imap-webhook-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/sibbl/imap-webhook-bridge/actions/workflows/ci.yml)
[![Container](https://img.shields.io/badge/ghcr.io-container-blue)](https://github.com/sibbl/imap-webhook-bridge/pkgs/container/imap-webhook-bridge)

A small, reliable bridge that watches an existing IMAP folder with IDLE and delivers new email as signed JSON webhooks.

It is deliberately not a mail server and does not need an inbound SMTP port or MX record.

## Why

IMAP `IDLE` is only a notification mechanism. Connections drop, events can be coalesced, and message sequence numbers change. This bridge treats notifications as hints, searches by UID after a durable cursor, and advances that cursor only after the webhook accepted the event.

Delivery semantics are **at least once**. Consumers should deduplicate using the stable `id` field or `Idempotency-Key` header.

## Quick start

```sh
cp .env.example .env
# edit .env
docker compose up -d
curl http://127.0.0.1:8080/healthz
```

Or run the published image directly:

```sh
docker run --rm --env-file .env -v imap-webhook-data:/data \
  ghcr.io/sibbl/imap-webhook-bridge:latest
```

No inbound network port is required. Port `8080` only serves optional liveness and readiness probes.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `IMAP_HOST` | required | IMAP server hostname |
| `IMAP_PORT` | `993` | IMAP port |
| `IMAP_SECURE` | `true` | TLS from connection start |
| `IMAP_USER` | required | IMAP username |
| `IMAP_PASSWORD` | required | Password or app password |
| `IMAP_MAILBOX` | `INBOX` | Folder watched with IDLE |
| `WEBHOOK_URL` | required | HTTPS endpoint receiving events |
| `WEBHOOK_BEARER_TOKEN` | empty | Optional `Authorization: Bearer` token |
| `WEBHOOK_SIGNING_SECRET` | empty | Optional HMAC-SHA256 secret, minimum 16 characters |
| `INITIAL_SYNC` | `new-only` | `new-only` ignores existing mail; `existing` backfills it |
| `STATE_PATH` | `./data/state.json` | Durable UID cursor file |
| `CONTENT_MODE` | `full` | `full` sends plain text and HTML; `plain` preserves plain text and sets `html` to `null` |
| `MAX_ATTACHMENT_BYTES` | `10485760` | Per-attachment inline limit; larger content is omitted |
| `WEBHOOK_MAX_ATTEMPTS` | `5` | Attempts for transient HTTP/network failures |
| `WEBHOOK_TIMEOUT_MS` | `30000` | Timeout per attempt |
| `HEALTH_PORT` | `8080` | Health HTTP server port |
| `LOG_LEVEL` | `info` | Pino log level |

For production, use a provider-specific app password. IMAP usually cannot restrict credentials to one folder even though the bridge opens only the configured mailbox read-only.

## Webhook contract

```json
{
  "specVersion": "1.0",
  "type": "email.received",
  "id": "stable-sha256-id",
  "occurredAt": "2026-07-19T09:00:00.000Z",
  "account": "agent@example.com",
  "mailbox": "Agent Intake",
  "uidValidity": "173123",
  "uid": 42,
  "messageId": "<message@example.com>",
  "subject": "Order shipped",
  "from": [{ "name": "Shop", "address": "shipping@example.com" }],
  "to": [{ "name": "", "address": "agent@example.com" }],
  "cc": [],
  "text": "Your order is on its way.",
  "html": null,
  "headers": { "subject": "Order shipped" },
  "attachments": []
}
```

Every request includes `Idempotency-Key` and `X-Imap-Webhook-Id`. With a signing secret it also includes:

- `X-Imap-Webhook-Timestamp`: Unix seconds
- `X-Imap-Webhook-Signature-256`: `sha256=<hex HMAC>` over `<timestamp>.<raw JSON body>`

Reject signatures with an old timestamp to prevent replay attacks. Respond with any `2xx` status to acknowledge delivery. The bridge retries network failures, `408`, `429`, and `5xx`; other `4xx` responses are permanent failures for that session and will be attempted again after reconnect.

Set `CONTENT_MODE=plain` for webhook consumers with strict request-body limits. MIME parsing still preserves the plain-text body and all message and attachment metadata, but omits the often much larger HTML representation. The original message remains unchanged in the read-only IMAP mailbox.

## Failure and recovery model

1. Open the configured mailbox read-only and read `UIDVALIDITY`/`UIDNEXT`.
2. Restore the atomic JSON cursor. A changed `UIDVALIDITY` starts a new UID namespace.
3. Search for all UIDs greater than the cursor and process them in order.
4. POST one event. Only a successful response advances the cursor.
5. Enter IDLE until the next change; reconnect with exponential backoff when needed.

The state volume is required for reliable restart behavior. Running multiple replicas against the same mailbox is not supported in the proof of concept.

## OpenClaw

Point `WEBHOOK_URL` at a mapped OpenClaw hook and set `WEBHOOK_BEARER_TOKEN` to its dedicated hook token. Use a mapping or small adapter to transform the email event into an isolated agent turn. Treat all email content as untrusted input and route it to a restricted agent.

## Development

```sh
corepack enable
pnpm install
pnpm check
docker build -t imap-webhook-bridge:dev .
```

The test suite covers cursor recovery, UIDVALIDITY changes, delivery ordering, retry behavior, HMAC signing, MIME parsing, attachment limits, configuration, health endpoints, and atomic state persistence.

## Current PoC boundaries

- one account and one mailbox per container
- file-backed cursor; no distributed locking
- attachments are inline or omitted, not object-storage backed
- password/app-password authentication; OAuth2 is not exposed yet
- no mutation such as marking read or moving messages

These constraints keep the reliability core small. Multi-account orchestration, OAuth2, Prometheus metrics, dead-letter storage, and S3-compatible attachments are sensible later additions.

## License

MIT
