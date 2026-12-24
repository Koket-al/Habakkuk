import mongoose from 'mongoose';
import { env } from './env.js';

let lastDbError = null;

export async function connectDatabase() {
  if (!env.mongodbUri) {
    lastDbError = 'MONGODB_URI is not configured';
    console.warn('[db] MONGODB_URI is not configured; using temporary in-memory fallback.');
    return false;
  }

  try {
    mongoose.set('strictQuery', true);
    console.log('[db] Connecting to MongoDB...');
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      family: 4
    });
    lastDbError = null;
    console.log(`[db] Connected to MongoDB (database: ${mongoose.connection.name || 'default'})`);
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

