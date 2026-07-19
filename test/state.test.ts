import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { JsonStateStore } from '../src/state.js';

describe('JsonStateStore', () => {
  it('returns null for a missing file and atomically persists state', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'iwb-')), 'nested', 'state.json');
    const store = new JsonStateStore(path);
    await expect(store.load()).resolves.toBeNull();
    await store.save({ uidValidity: '42', lastUid: 7 });
    await expect(store.load()).resolves.toEqual({ uidValidity: '42', lastUid: 7 });
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ uidValidity: '42', lastUid: 7 });
  });

  it('rejects corrupt state', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'iwb-')), 'state.json');
    await writeFile(path, '{"lastUid":"oops"}');
    await expect(new JsonStateStore(path).load()).rejects.toThrow('Invalid state file');
  });
});
