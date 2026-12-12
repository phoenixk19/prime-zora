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
import { validateProductInput } from "@/lib/product-validation";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireLiveBackend();
    requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const { id } = await params;
    if (!id || id.length > INPUT_LIMITS.product.id) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    const { prisma } = await import("@/lib/prisma");
    const product = await prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }
    return Response.json({ product });
  } catch (error) {
    return apiErrorResponse(error);
  }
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
    if (!id || id.length > INPUT_LIMITS.product.id) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    const body = await readJsonBody(request);
    if (!isRecord(body)) {
      throw new ApiError(400, "Invalid product data.", "INVALID_PRODUCT");
    }
    const { prisma } = await import("@/lib/prisma");
    const current = await prisma.product.findUnique({ where: { id } });
    if (!current) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    if (
      body.isActive !== undefined &&
      typeof body.isActive !== "boolean"
    ) {
      throw new ApiError(400, "Product status must be active or inactive.", "INVALID_PRODUCT");
    }
    const validation = validateProductInput({ ...current, ...body });
    if (!validation.success) {
      throw new ApiError(400, validation.error, "INVALID_PRODUCT");
    }

    const product = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.product.update({
        where: { id },
        data: {
          ...validation.data,
          ...(typeof body.isActive === "boolean"
            ? { isActive: body.isActive }
            : {}),
        },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "UPDATE",
          entity: "Product",
          entityId: id,
          details: { slug: updated.slug },
        },
      });
      return updated;
    });

    return Response.json({ product });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return Response.json(
        { error: "A product already uses that slug or SKU.", code: "PRODUCT_CONFLICT" },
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
    if (!id || id.length > INPUT_LIMITS.product.id) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    const { prisma } = await import("@/lib/prisma");
    const product = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.product.findUnique({ where: { id } });
      if (!existing) {
        throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
      }
      const updated = await transaction.product.update({
        where: { id },
        data: { isActive: false },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "ARCHIVE",
          entity: "Product",
          entityId: id,
        },
      });
      return updated;
    });
    return Response.json({ product });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
