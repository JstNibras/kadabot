import mongoose from 'mongoose';

process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'test-secret';
process.env.ENCRYPTION_KEY = 'test-key';
process.env.MONGO_URL = process.env.TEST_MONGO_URL || 'mongodb://127.0.0.1:27017/kadabot_test';

export const M = await import('../src/models.js');

export async function start() {
  await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
export const stop = async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); };

/** The app on a free port. call() sends JSON and returns the status and the answer. */
export async function serve() {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, cookie = '') => {
    const res = await fetch(base + path, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') };
  };
  /** Makes a new shop and returns call() for its owner. */
  const owner = async (name) => {
    const r = await call('POST', '/api/auth/signup', { email: `${name}@example.com`, password: 'password-1', shopName: name });
    if (r.status !== 201) throw new Error(r.data.error);
    return (method, path, body) => call(method, path, body, r.cookie.split(';')[0]);
  };
  return { call, owner, close: () => server.close() };
}
