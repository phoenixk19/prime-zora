import { NextResponse, type NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import {
  setAdminSessionCookie,
  verifyAdminEmail,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    await enforceRateLimit(request, "adminLoginIp");
    const body = await readJsonBody(request, 8 * 1024);
    if (
      !isRecord(body) ||
      typeof body.email !== "string" ||
      body.email.trim().length > 254 ||
      typeof body.password !== "string" ||
      body.password.length > 256
    ) {
      throw new ApiError(400, "Enter a valid email and password.", "INVALID_CREDENTIALS");
    }

    const email = body.email.trim();
    await enforceRateLimit(request, "adminLoginAccount", email);
    const validPassword = verifyAdminPassword(body.password);
    const validEmail = verifyAdminEmail(email);
    if (!validPassword || !validEmail) {
      throw new ApiError(401, "Email or password is incorrect.", "INVALID_CREDENTIALS");
    }

    const response = NextResponse.json({ authenticated: true });
    setAdminSessionCookie(response, email);
    return response;
  } catch (error) {
    return apiErrorResponse(error);
  }
}
