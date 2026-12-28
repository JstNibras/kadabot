import mongoose from 'mongoose';
import { config } from './config.js';
import { app } from './app.js';

await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 }).catch((e) => {
  console.error(`Cannot reach MongoDB at ${config.mongoUrl.replace(/\/\/.*@/, '//***@')}. Is it running?\n${e.message}`);
  process.exit(1);
});
app.listen(config.port, () => console.log(`KadaBot server: http://localhost:${config.port}  | demo mode: ${config.demo}`));
