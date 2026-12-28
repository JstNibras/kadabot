import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const file = new URL('../src/config.js', import.meta.url).href;
// Every setting is given here, so a developer's own .env file cannot change the result.
const load = (env) => spawnSync(process.execPath, ['--input-type=module', '-e', `const { config } = await import('${file}'); console.log(JSON.stringify(config));`], { env: { PATH: process.env.PATH, JWT_SECRET: '', ENCRYPTION_KEY: '', ...env }, encoding: 'utf8' });

test('real mode does not start without secret keys', () => {
  const r = load({ DEMO_MODE: 'false' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /JWT_SECRET is missing/);
});

test('demo mode makes temporary keys, and addresses lose their last slash', () => {
  const r = load({ DEMO_MODE: 'true', PUBLIC_URL: 'https://example.com/' });
  assert.equal(r.status, 0, r.stderr);
  const config = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.equal(config.jwtSecret.length, 64);
  assert.equal(config.publicUrl, 'https://example.com');
});
