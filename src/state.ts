import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { BridgeState, StateStore } from './types.js';

function isBridgeState(value: unknown): value is BridgeState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Record<string, unknown>;
  return typeof state.uidValidity === 'string' && Number.isSafeInteger(state.lastUid) && Number(state.lastUid) >= 0;
}

export class JsonStateStore implements StateStore {
  constructor(private readonly path: string) {}

  async load(): Promise<BridgeState | null> {
    try {
      const value: unknown = JSON.parse(await readFile(this.path, 'utf8'));
      if (!isBridgeState(value)) throw new Error(`Invalid state file: ${this.path}`);
      return value;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async save(state: BridgeState): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, this.path);
  }
}
