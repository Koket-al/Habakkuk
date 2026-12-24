import dns from 'node:dns';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dns.setDefaultResultOrder('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function toPositiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toPositiveInt(process.env.PORT, 5000),
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModelAnalysis: (process.env.GEMINI_MODEL_ANALYSIS || 'gemini-3.8-flash').trim(),
  geminiModelChat: (process.env.GEMINI_MODEL_CHAT || 'gemini-3.5-flash-lite').trim(),
  tavilyApiKey: (process.env.TAVILY_API_KEY || '').trim(),
  frontendOrigins: (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  dailyAiLimit: toPositiveInt(process.env.DAILY_AI_LIMIT, 40),
  dailySearchLimit: toPositiveInt(process.env.DAILY_SEARCH_LIMIT, 60)
};

export function getIntegrationStatus() {
  return {
    mongodb: env.mongodbUri ? 'yes' : 'no',
    gemini: env.geminiApiKey ? 'yes' : 'no',
    tavily: env.tavilyApiKey ? 'yes' : 'no'
  };
}

