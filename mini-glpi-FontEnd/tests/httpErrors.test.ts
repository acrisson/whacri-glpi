import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {once} from 'node:events';
import {httpErrorHandler} from '../httpErrors';

test('invalid and oversized JSON return safe JSON errors', async () => {
  const app = express();
  app.use(express.json({limit: '100b'}));
  app.post('/api/test', (_req, res) => res.json({ok: true}));
  app.use(httpErrorHandler);
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    for (const [body, expected] of [['{"secret":', 400], [JSON.stringify({secret: 'x'.repeat(200)}), 413]] as const) {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/test`, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body,
      });
      assert.equal(response.status, expected);
      assert.match(response.headers.get('content-type') || '', /application\/json/);
      const payload = await response.json();
      assert.equal(typeof payload.error, 'string');
      assert.ok(!JSON.stringify(payload).includes('secret'));
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
