import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireLiveBackend } from "@/lib/backend-mode";
import { INPUT_LIMITS } from "@/lib/input-limits";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCustomerUser } from "@/lib/supabase-server";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getProfileName(user: { user_metadata: Record<string, unknown> }): string {
  return typeof user.user_metadata.name === "string"
    ? user.user_metadata.name.slice(0, 100)
    : "";
}

export async function GET(request: NextRequest) {
  try {
    requireLiveBackend();
    await enforceRateLimit(request, "customerData");
    const user = await getCustomerUser(request);
    const { prisma } = await import("@/lib/prisma");
    const profile = await prisma.customer.findUnique({
      where: { authUserId: user.id },
      select: {
        name: true,
        email: true,
        phone: true,
        address: true,
        city: true,
        district: true,
        postalCode: true,
      },
    });

    return Response.json({
      profile: profile ?? {
        name: getProfileName(user),
        email: user.email ?? null,
        phone: "",
        address: "",
        city: "",
        district: "",
        postalCode: "",
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    await enforceRateLimit(request, "customerData");
    const user = await getCustomerUser(request);
    if (!user.email) {
      throw new ApiError(400, "A verified account email is required.", "CUSTOMER_EMAIL_REQUIRED");
    }

    const body = await readJsonBody(request, 16 * 1024);
    if (
      !isRecord(body) ||
      typeof body.name !== "string" ||
      !body.name.trim() ||
      body.name.trim().length > INPUT_LIMITS.customer.firstName + INPUT_LIMITS.customer.lastName + 1
    ) {
      throw new ApiError(400, "Enter a valid name.", "INVALID_PROFILE");
    }

    const textLimits = [
      ["phone", INPUT_LIMITS.customer.phone],
      ["address", INPUT_LIMITS.customer.address],
      ["city", INPUT_LIMITS.customer.city],
      ["district", INPUT_LIMITS.checkout.district],
      ["postalCode", INPUT_LIMITS.customer.postalCode],
    ] as const;
    const fields: {
      phone?: string | null;
      address?: string | null;
      city?: string | null;
      district?: string | null;
      postalCode?: string | null;
    } = {};
    for (const [field, maximum] of textLimits) {
      const value = body[field];
      if (value !== undefined && typeof value !== "string") {
        throw new ApiError(400, `${field} must be text.`, "INVALID_PROFILE");
      }
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed.length > maximum) {
          throw new ApiError(400, `${field} is too long.`, "INVALID_PROFILE");
        }
        fields[field] = trimmed || null;
      }
    }

    const { prisma } = await import("@/lib/prisma");
    const name = body.name.trim();
    const profile = await prisma.customer.upsert({
      where: { authUserId: user.id },
      update: { name, email: user.email, ...fields },
      create: {
        authUserId: user.id,
        name,
        email: user.email,
        ...fields,
      },
      select: {
        name: true,
        email: true,
        phone: true,
        address: true,
        city: true,
        district: true,
        postalCode: true,
      },
    });
    return Response.json({ profile });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
