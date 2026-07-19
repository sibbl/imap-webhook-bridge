# AGENTS.md

## Mission

Maintain a small, reliable IMAP IDLE to webhook bridge. Reliability and predictable recovery matter more than feature count.

## Architecture invariants

- Delivery is **at least once**. Never advance the cursor before a successful webhook response.
- Message identity is `(account, mailbox, UIDVALIDITY, UID)`. Do not use sequence numbers as durable identity.
- A UIDVALIDITY change invalidates the previous cursor.
- IMAP notifications are hints. Always search for UIDs after the stored cursor; never assume one event equals one message.
- Secrets must not appear in logs, state files, webhook bodies, fixtures, or error messages.
- The default initial sync is `new-only` to prevent accidental bulk exfiltration of an existing mailbox.
- Keep the IMAP mailbox read-only unless a future opt-in feature explicitly requires mutation.

## Development

```sh
corepack enable
pnpm install
pnpm check
docker build -t imap-webhook-bridge:dev .
```

Use Node.js 22 and the pnpm version pinned in `package.json`. Add regression tests for every bug. Prefer dependency injection and deterministic unit tests; use integration tests when behavior depends on the IMAP or HTTP protocol.

## Code organization

- `src/imap.ts`: ImapFlow adapter only.
- `src/bridge.ts`: recovery and delivery orchestration, independent of ImapFlow.
- `src/event.ts`: RFC 822/MIME to stable webhook event.
- `src/webhook.ts`: HTTP delivery, authentication, signing, and retry policy.
- `src/state.ts`: durable cursor persistence.
- `test/`: behavior-focused tests; helpers are not production abstractions.

## Pull requests

- Run `pnpm check` and a Docker build.
- Explain delivery-semantics changes explicitly.
- Update README and `.env.example` for configuration changes.
- Do not reduce coverage thresholds to make CI pass.
- Keep commits focused and use Conventional Commit subjects.
