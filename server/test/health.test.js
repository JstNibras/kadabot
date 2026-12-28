import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DEMO_MODE = 'true';
const { app } = await import('../src/app.js');

test('health check answers, and broken JSON is refused politely', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true });
  const bad = await fetch(`${base}/api/health`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(bad.status, 400);
});
