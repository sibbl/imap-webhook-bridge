import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { startHealthServer } from '../src/health.js';

describe('health server', () => {
  it('reports liveness, readiness and unknown routes', async () => {
    let ready = false;
    const server = startHealthServer(0, () => ready);
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('missing address');
    const base = `http://127.0.0.1:${address.port}`;
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
    expect((await fetch(`${base}/readyz`)).status).toBe(503);
    ready = true;
    expect((await fetch(`${base}/readyz`)).status).toBe(200);
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    server.close();
  });
});
