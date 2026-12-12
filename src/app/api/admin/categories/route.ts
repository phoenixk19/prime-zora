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
import { validateCategoryInput } from "@/lib/category-validation";

export const runtime = "nodejs";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export async function GET(request: NextRequest) {
  try {
    requireLiveBackend();
    requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const { prisma } = await import("@/lib/prisma");
    const categories = await prisma.category.findMany({
      orderBy: { name: "asc" },
    });
    return Response.json({ categories });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    const admin = requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const validation = validateCategoryInput(await readJsonBody(request));
    if (!validation.success) {
      throw new ApiError(400, validation.error, "INVALID_CATEGORY");
    }

    const { prisma } = await import("@/lib/prisma");
    const category = await prisma.$transaction(async (transaction) => {
      const created = await transaction.category.create({
        data: validation.data,
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "CREATE",
          entity: "Category",
          entityId: created.id,
          details: { slug: created.slug },
        },
      });
      return created;
    });
    return Response.json({ category }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return Response.json(
        { error: "A category already uses that slug.", code: "CATEGORY_CONFLICT" },
        { status: 409 }
      );
    }
    return apiErrorResponse(error);
  }
}
