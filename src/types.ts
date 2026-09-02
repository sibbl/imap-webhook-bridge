export interface BridgeState {
  uidValidity: string;
  lastUid: number;
}

export type ContentMode = 'full' | 'plain';

export interface AttachmentPayload {
  filename: string | null;
  contentType: string;
  size: number;
  contentBase64?: string;
  omitted?: true;
}

export interface MailEvent {
  specVersion: '1.0';
  type: 'email.received';
  id: string;
  occurredAt: string;
  account: string;
  mailbox: string;
  uidValidity: string;
  uid: number;
  messageId: string | null;
  subject: string | null;
  from: Array<{ name: string; address: string }>;
  to: Array<{ name: string; address: string }>;
  cc: Array<{ name: string; address: string }>;
  text: string | null;
  html: string | null;
  headers: Record<string, string>;
  attachments: AttachmentPayload[];
}

export interface RawMessage {
  uid: number;
  source: Buffer;
  internalDate?: Date;
}

export interface MailboxSession {
  readonly uidValidity: string;
  readonly uidNext: number;
  searchUids(fromUid: number): Promise<number[]>;
  fetch(uid: number): Promise<RawMessage>;
  waitForChange(signal: AbortSignal): Promise<void>;
  close(): Promise<void>;
}

export interface MailboxClient {
  open(signal: AbortSignal): Promise<MailboxSession>;
}

export interface StateStore {
  load(): Promise<BridgeState | null>;
  save(state: BridgeState): Promise<void>;
}

export interface EventSink {
  deliver(event: MailEvent): Promise<void>;
}
