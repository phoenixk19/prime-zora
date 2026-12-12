import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { PAGINATION_LIMITS, parsePagination } from "@/lib/pagination-limits";
import { enforceRateLimit } from "@/lib/rate-limit";
import { validateProductInput } from "@/lib/product-validation";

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
    const pagination = parsePagination(
      request.nextUrl.searchParams,
      PAGINATION_LIMITS.adminProducts
    );
    if (!pagination) {
      throw new ApiError(400, "Invalid pagination.", "INVALID_PAGINATION");
    }

    const search = (request.nextUrl.searchParams.get("q") ?? "").trim();
    if (search.length > 100) {
      throw new ApiError(400, "Search query is too long.", "INVALID_SEARCH");
    }
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { brand: { contains: search, mode: "insensitive" as const } },
            { category: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {};

    const { prisma } = await import("@/lib/prisma");
    const [products, total] = await prisma.$transaction([
      prisma.product.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.product.count({ where }),
    ]);

    return Response.json({
      products,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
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
    const body = await readJsonBody(request);
    const validation = validateProductInput(body);
    if (!validation.success) {
      throw new ApiError(400, validation.error, "INVALID_PRODUCT");
    }

    const { prisma } = await import("@/lib/prisma");
    const product = await prisma.$transaction(async (transaction) => {
      const created = await transaction.product.create({
        data: validation.data,
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "CREATE",
          entity: "Product",
          entityId: created.id,
          details: { slug: created.slug },
        },
      });
      return created;
    });

    return Response.json({ product }, { status: 201 });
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
