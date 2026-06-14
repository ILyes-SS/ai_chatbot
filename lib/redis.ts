import Redis from 'ioredis';

const globalForRedis: any = globalThis;

export const redis =
  globalForRedis.redis ||
  new Redis(process.env.REDIS_URL || 'redis://localhost:6379'); // Replace with your connection string

if (process.env.NODE_ENV !== 'production') {
  globalForRedis.redis = redis;
}
