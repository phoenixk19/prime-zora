import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

function isAnnouncementList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 100 &&
    value.every(
      (item) =>
        typeof item === "string" &&
        item.trim().length > 0 &&
        item.trim().length <= 300
    )
  );
}

export async function GET(request: NextRequest) {
  try {
    requireLiveBackend();
    requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const { prisma } = await import("@/lib/prisma");
    const setting = await prisma.storefrontSetting.findUnique({
      where: { key: "announcements" },
      select: { value: true },
    });
    if (!setting) return Response.json({ announcements: [] });
    if (!isAnnouncementList(setting.value)) {
      throw new ApiError(
        500,
        "Stored storefront announcements are invalid.",
        "STOREFRONT_ANNOUNCEMENTS_INVALID"
      );
    }
    return Response.json({ announcements: setting.value });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    const admin = requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const body = await readJsonBody(request, 40 * 1024);
    const announcements =
      typeof body === "object" &&
      body !== null &&
      !Array.isArray(body) &&
      "announcements" in body
        ? body.announcements
        : null;
    if (!isAnnouncementList(announcements)) {
      throw new ApiError(
        400,
        "Provide up to 100 valid announcements.",
        "INVALID_ANNOUNCEMENTS"
      );
    }
    const cleaned = announcements.map((item) => item.trim());
    const { prisma } = await import("@/lib/prisma");
    await prisma.$transaction(async (transaction) => {
      await transaction.storefrontSetting.upsert({
        where: { key: "announcements" },
        update: { value: cleaned },
        create: { key: "announcements", value: cleaned },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "UPDATE",
          entity: "StorefrontSetting",
          entityId: "announcements",
        },
      });
    });
    return Response.json({ announcements: cleaned });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
