import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api-response";
import {
  RATE_LIMIT_POLICIES,
  type RateLimitPolicyName,
} from "@/lib/rate-limit-policies";

type RateLimitEntry = {
  timestamps: number[];
};

const rateLimitEntries = new Map<string, RateLimitEntry>();
const MAX_RATE_LIMIT_ENTRIES = 10_000;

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

function parseWindowMs(window: string): number {
  const match = /^(\d+)\s+(s|m|h|d)$/.exec(window);
  if (!match) return 60_000;

  const amount = Number(match[1]);
  const unitMs =
    match[2] === "s"
      ? 1_000
      : match[2] === "m"
        ? 60_000
        : match[2] === "h"
          ? 3_600_000
          : 86_400_000;
  return amount * unitMs;
}

export function isRateLimitExceeded(
  timestamps: number[],
  now: number,
  limit: number,
  windowMs: number
): boolean {
  const recent = timestamps.filter((timestamp) => now - timestamp < windowMs);
  return recent.length >= limit;
}

export async function enforceRateLimit(
  request: NextRequest,
  policyName: RateLimitPolicyName,
  identity?: string
): Promise<void> {
  const key = identity
    ? `identity:${hashIdentity(identity.trim().toLowerCase())}`
    : `ip:${hashIdentity(getRequestIp(request))}`;
  const policy = RATE_LIMIT_POLICIES[policyName];
  const windowMs = parseWindowMs(policy.window);
  const now = Date.now();
  const entryKey = `${policyName}:${key}`;
  const entry = rateLimitEntries.get(entryKey);
  const timestamps = entry?.timestamps.filter((timestamp) => now - timestamp < windowMs) ?? [];

  if (isRateLimitExceeded([...timestamps, now], now, policy.limit, windowMs)) {
    const retryAfter = Math.max(1, Math.ceil(windowMs / 1000));
    throw new ApiError(
      429,
      "Too many requests. Please try again later.",
      "RATE_LIMITED",
      { "Retry-After": String(retryAfter) }
    );
  }

  timestamps.push(now);
  rateLimitEntries.set(entryKey, { timestamps });

  if (rateLimitEntries.size > MAX_RATE_LIMIT_ENTRIES) {
    for (const [existingKey, existingEntry] of rateLimitEntries) {
      const recent = existingEntry.timestamps.filter((timestamp) => now - timestamp < 86_400_000);
      if (recent.length === 0) {
        rateLimitEntries.delete(existingKey);
      } else {
        existingEntry.timestamps = recent;
      }
      if (rateLimitEntries.size <= MAX_RATE_LIMIT_ENTRIES) break;
    }
  }
}
