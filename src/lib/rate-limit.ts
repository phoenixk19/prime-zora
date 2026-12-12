import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api-response";
import {
  RATE_LIMIT_POLICIES,
  type RateLimitPolicyName,
} from "@/lib/rate-limit-policies";

const limiters = new Map<RateLimitPolicyName, Ratelimit>();
let redis: Redis | null = null;

function getRedis(): Redis {
  if (redis) return redis;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new ApiError(
      503,
      "Shared request protection is temporarily unavailable.",
      "RATE_LIMITER_CONFIGURATION_INVALID"
    );
  }

  redis = new Redis({ url, token });
  return redis;
}

function getLimiter(policyName: RateLimitPolicyName): Ratelimit {
  const existing = limiters.get(policyName);
  if (existing) return existing;

  const policy = RATE_LIMIT_POLICIES[policyName];
  const limiter = new Ratelimit({
    redis: getRedis(),
    limiter: Ratelimit.slidingWindow(policy.limit, policy.window),
    prefix: `primezora:${policyName}`,
    analytics: false,
  });
  limiters.set(policyName, limiter);
  return limiter;
}

function hashIdentity(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function getRequestIp(request: NextRequest): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

export async function enforceRateLimit(
  request: NextRequest,
  policyName: RateLimitPolicyName,
  identity?: string
): Promise<void> {
  if (process.env.NODE_ENV !== "production" && !process.env.UPSTASH_REDIS_REST_URL) {
    return;
  }

  const key = identity
    ? `identity:${hashIdentity(identity.trim().toLowerCase())}`
    : `ip:${hashIdentity(getRequestIp(request))}`;

  let success: boolean;
  let reset: number;
  try {
    const result = await getLimiter(policyName).limit(key);
    success = result.success;
    reset = result.reset;
  } catch {
    throw new ApiError(
      503,
      "Shared request protection is temporarily unavailable.",
      "RATE_LIMITER_UNAVAILABLE"
    );
  }

  if (!success) {
    const retryAfter = Math.max(
      1,
      Math.ceil((reset - Date.now()) / 1000)
    );
    throw new ApiError(
      429,
      "Too many requests. Please try again later.",
      "RATE_LIMITED",
      { "Retry-After": String(retryAfter) }
    );
  }
}
