import Redis from "ioredis";
import { env } from "../config/env";

const createRedisClient = () => {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 3000),
  });

  client.on("error", (err) => {
    console.error("[Redis] Connection error:", err.message);
  });

  client.on("connect", () => {
    console.log("[Redis] Connected");
  });

  return client;
};

export const redis = createRedisClient();

// BullMQ requires maxRetriesPerRequest: null — separate connection
export const bullmqRedis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  retryStrategy: (times) => Math.min(times * 100, 3000),
});

// Sliding window rate limit Lua script (reused from rate-limiter-service pattern)
export const slidingWindowScript = `
  local key = KEYS[1]
  local now = tonumber(ARGV[1])
  local window = tonumber(ARGV[2])
  local limit = tonumber(ARGV[3])
  local id = ARGV[4]

  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
  local count = redis.call('ZCARD', key)

  if count >= limit then
    return 0
  end

  redis.call('ZADD', key, now, id)
  redis.call('PEXPIRE', key, window)
  return limit - count - 1
`;

// Atomic check-and-increment for quota
export const quotaCheckScript = `
  local key = KEYS[1]
  local limit = tonumber(ARGV[1])
  local delta = tonumber(ARGV[2])
  local current = tonumber(redis.call('GET', key)) or 0
  if limit > 0 and current + delta > limit then
    return 0
  end
  redis.call('INCRBY', key, delta)
  return 1
`;
