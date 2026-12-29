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
