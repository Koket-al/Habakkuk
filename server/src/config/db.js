import mongoose from 'mongoose';
import { env } from './env.js';

let lastDbError = null;

export async function connectDatabase() {
  if (!env.mongodbUri) {
    lastDbError = 'MONGODB_URI is not configured';
    return false;
  }

  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 10
    });
    lastDbError = null;
    return true;
  } catch (err) {
    lastDbError = err?.message ? 'MongoDB connection failed' : 'Unknown database error';
    console.error('[db] Connection error:', err.message);
    return false;
  }
}

export function getDatabaseHealth() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  const readyState = mongoose.connection.readyState;
  return {
    connected: readyState === 1,
    state: states[readyState] || 'unknown',
    error: readyState === 1 ? null : lastDbError
  };
}

