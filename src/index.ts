import pino from 'pino';
import { Bridge } from './bridge.js';
import { loadConfig } from './config.js';
import { startHealthServer } from './health.js';
import { ImapFlowClient } from './imap.js';
import { JsonStateStore } from './state.js';
import { WebhookSink } from './webhook.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const controller = new AbortController();
let running = true;
const health = startHealthServer(config.healthPort, () => running && !controller.signal.aborted);

const stop = () => {
  running = false;
  controller.abort();
  health.close();
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

const bridge = new Bridge(
  new ImapFlowClient(config.imap),
  new JsonStateStore(config.statePath),
  new WebhookSink(config.webhook),
  logger,
  {
    account: config.imap.user,
    mailbox: config.imap.mailbox,
    initialSync: config.initialSync,
    contentMode: config.contentMode,
    maxAttachmentBytes: config.maxAttachmentBytes,
  },
);

logger.info({ mailbox: config.imap.mailbox, healthPort: config.healthPort }, 'Starting IMAP webhook bridge');
await bridge.run(controller.signal);
