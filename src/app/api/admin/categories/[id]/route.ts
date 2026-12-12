import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { INPUT_LIMITS } from "@/lib/input-limits";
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

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    const admin = requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const { id } = await params;
    if (!id || id.length > INPUT_LIMITS.category.id) {
      throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
    }
    const body = await readJsonBody(request);
    const validation = validateCategoryInput(body, { partial: true });
    if (!validation.success) {
      throw new ApiError(400, validation.error, "INVALID_CATEGORY");
    }

    const { prisma } = await import("@/lib/prisma");
    const category = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.category.findUnique({ where: { id } });
      if (!existing) {
        throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
      }
      const updated = await transaction.category.update({
        where: { id },
        data: validation.data,
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "UPDATE",
          entity: "Category",
          entityId: id,
          details: { slug: updated.slug },
        },
      });
      return updated;
    });
    return Response.json({ category });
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

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    const admin = requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const { id } = await params;
    if (!id || id.length > INPUT_LIMITS.category.id) {
      throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
    }

    const { prisma } = await import("@/lib/prisma");
    const category = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.category.findUnique({ where: { id } });
      if (!existing) {
        throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
      }
      const updated = await transaction.category.update({
        where: { id },
        data: { isActive: false },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "ARCHIVE",
          entity: "Category",
          entityId: id,
        },
      });
      return updated;
    });
    return Response.json({ category });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
