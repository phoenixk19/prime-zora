import {
  createHmac,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/lib/api-response";

export const ADMIN_SESSION_COOKIE = "primezora_admin_session";
const ADMIN_SESSION_SECONDS = 12 * 60 * 60;

type AdminSession = {
  email: string;
  expiresAt: number;
};

function decodeBase64Url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    return Buffer.from(value, "base64url");
  } catch {
    return null;
  }
}

function getSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new ApiError(
      503,
      "Admin authentication is not configured.",
      "ADMIN_AUTH_CONFIGURATION_INVALID"
    );
  }
  return secret;
}

export function verifyAdminPassword(password: string): boolean {
  const storedHash = process.env.ADMIN_PASSWORD_HASH;
  if (!storedHash) {
    throw new ApiError(
      503,
      "Admin authentication is not configured.",
      "ADMIN_AUTH_CONFIGURATION_INVALID"
    );
  }

  if (storedHash.startsWith("pbkdf2-sha256-base64:")) {
    let record: unknown;
    try {
      record = JSON.parse(
        Buffer.from(storedHash.slice("pbkdf2-sha256-base64:".length), "base64url").toString("utf8")
      );
    } catch {
      throw new ApiError(
        503,
        "Admin password hash configuration is invalid.",
        "ADMIN_AUTH_CONFIGURATION_INVALID"
      );
    }

    if (
      typeof record !== "object" ||
      record === null ||
      !("iterations" in record) ||
      typeof record.iterations !== "number" ||
      !("salt" in record) ||
      typeof record.salt !== "string" ||
      !("hash" in record) ||
      typeof record.hash !== "string"
    ) {
      throw new ApiError(
        503,
        "Admin password hash configuration is invalid.",
        "ADMIN_AUTH_CONFIGURATION_INVALID"
      );
    }

    const iterations = record.iterations;
    const salt = decodeBase64Url(record.salt);
    const expectedHash = decodeBase64Url(record.hash);
    if (
      !Number.isInteger(iterations) ||
      iterations < 100_000 ||
      iterations > 1_000_000 ||
      !salt ||
      salt.length < 16 ||
      !expectedHash ||
      expectedHash.length !== 32
    ) {
      throw new ApiError(
        503,
        "Admin password hash configuration is invalid.",
        "ADMIN_AUTH_CONFIGURATION_INVALID"
      );
    }

    const actualHash = pbkdf2Sync(password, salt, iterations, 32, "sha256");
    return timingSafeEqual(actualHash, expectedHash);
  }

  const [algorithm, iterationsText, saltText, hashText, extra] =
    storedHash.split("$");
  const iterations = Number(iterationsText);
  const salt = decodeBase64Url(saltText ?? "");
  const expectedHash = decodeBase64Url(hashText ?? "");
  if (
    algorithm !== "pbkdf2-sha256" ||
    extra !== undefined ||
    !Number.isInteger(iterations) ||
    iterations < 100_000 ||
    iterations > 1_000_000 ||
    !salt ||
    salt.length < 16 ||
    !expectedHash ||
    expectedHash.length !== 32
  ) {
    throw new ApiError(
      503,
      "Admin password hash configuration is invalid.",
      "ADMIN_AUTH_CONFIGURATION_INVALID"
    );
  }

  const actualHash = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  return timingSafeEqual(actualHash, expectedHash);
}

export function verifyAdminEmail(email: string): boolean {
  const configuredEmail = process.env.ADMIN_EMAIL;
  if (!configuredEmail) {
    throw new ApiError(
      503,
      "Admin authentication is not configured.",
      "ADMIN_AUTH_CONFIGURATION_INVALID"
    );
  }

  const submitted = Buffer.from(email.trim().toLowerCase());
  const configured = Buffer.from(configuredEmail.trim().toLowerCase());
  return (
    submitted.length === configured.length &&
    timingSafeEqual(submitted, configured)
  );
}

function signPayload(payload: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
}

export function createAdminSessionToken(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email: email.trim().toLowerCase(),
      expiresAt: Math.floor(Date.now() / 1000) + ADMIN_SESSION_SECONDS,
    } satisfies AdminSession)
  ).toString("base64url");

  return `${payload}.${signPayload(payload)}`;
}

export function getAdminSession(request: NextRequest): AdminSession | null {
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;

  const expected = Buffer.from(signPayload(payload));
  const submitted = Buffer.from(signature);
  if (
    expected.length !== submitted.length ||
    !timingSafeEqual(expected, submitted)
  ) {
    return null;
  }

  const decoded = decodeBase64Url(payload);
  if (!decoded) return null;

  try {
    const session: unknown = JSON.parse(decoded.toString("utf8"));
    if (
      typeof session !== "object" ||
      session === null ||
      !("email" in session) ||
      typeof session.email !== "string" ||
      !("expiresAt" in session) ||
      typeof session.expiresAt !== "number" ||
      session.expiresAt <= Math.floor(Date.now() / 1000) ||
      !verifyAdminEmail(session.email)
    ) {
      return null;
    }
    return { email: session.email, expiresAt: session.expiresAt };
  } catch {
    return null;
  }
}

export function requireAdmin(request: NextRequest): AdminSession {
  const session = getAdminSession(request);
  if (!session) {
    throw new ApiError(401, "Admin sign-in is required.", "ADMIN_AUTH_REQUIRED");
  }
  return session;
}

export function setAdminSessionCookie(
  response: NextResponse,
  email: string
): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, createAdminSessionToken(email), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_SESSION_SECONDS,
  });
}

export function clearAdminSessionCookie(response: NextResponse): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function createAdminPasswordHash(password: string): string {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 310_000, 32, "sha256");
  return `pbkdf2-sha256$310000$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}
