// Creates server/.env with fresh secret keys. Never overwrites an existing one.
import fs from 'node:fs';
import crypto from 'node:crypto';
const to = new URL('../server/.env', import.meta.url);
if (fs.existsSync(to)) console.log('server/.env already exists, left as it is.');
else {
  const key = () => crypto.randomBytes(32).toString('hex');
  const text = fs.readFileSync(new URL('../server/.env.example', import.meta.url), 'utf8')
    .replace(/^JWT_SECRET=$/m, `JWT_SECRET=${key()}`).replace(/^ENCRYPTION_KEY=$/m, `ENCRYPTION_KEY=${key()}`).replace(/^META_VERIFY_TOKEN=$/m, `META_VERIFY_TOKEN=${key().slice(0, 24)}`);
  fs.writeFileSync(to, text);
  console.log('Created server/.env');
}
