import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { getStorefrontContent } from "@/lib/storefront-content-server";
import { validateStorefrontContent } from "@/lib/storefront-content";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    requireLiveBackend();
    requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    return Response.json({ content: await getStorefrontContent() });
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
    const content = await readJsonBody(request, 64 * 1024);
    if (!validateStorefrontContent(content)) {
      throw new ApiError(
        400,
        "Storefront content has an invalid shape or unsafe URL.",
        "INVALID_STOREFRONT_CONTENT"
      );
    }

    const { prisma } = await import("@/lib/prisma");
    await prisma.$transaction(async (transaction) => {
      await transaction.storefrontSetting.upsert({
        where: { key: "content" },
        update: { value: content },
        create: { key: "content", value: content },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "UPDATE",
          entity: "StorefrontSetting",
          entityId: "content",
        },
      });
    });
    return Response.json({ content });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
