import mongoose from 'mongoose';
import { config } from './config.js';
import { app } from './app.js';
import { startJobs } from './services/jobs.js';

await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 }).catch((e) => {
  console.error(`Cannot reach MongoDB at ${config.mongoUrl.replace(/\/\/.*@/, '//***@')}. Is it running?\n${e.message}`);
  process.exit(1);
});
await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // unique indexes must exist before the first message
startJobs();
app.listen(config.port, () => console.log(`KadaBot server: http://localhost:${config.port}  | demo mode: ${config.demo}`));
