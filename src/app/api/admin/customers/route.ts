import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { INPUT_LIMITS } from "@/lib/input-limits";
import { PAGINATION_LIMITS, parsePagination } from "@/lib/pagination-limits";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    requireLiveBackend();
    requireAdmin(request);
    await enforceRateLimit(request, "adminData");
    const pagination = parsePagination(
      request.nextUrl.searchParams,
      PAGINATION_LIMITS.adminCustomers
    );
    if (!pagination) {
      throw new ApiError(400, "Invalid pagination.", "INVALID_PAGINATION");
    }

    const search = (request.nextUrl.searchParams.get("q") ?? "").trim();
    if (search.length > INPUT_LIMITS.customer.search) {
      throw new ApiError(400, "Search query is too long.", "INVALID_SEARCH");
    }
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { city: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {};

    const { prisma } = await import("@/lib/prisma");
    const [customers, total] = await prisma.$transaction([
      prisma.customer.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          city: true,
          _count: { select: { orders: true } },
        },
      }),
      prisma.customer.count({ where }),
    ]);

    return Response.json({
      customers: customers.map(({ _count, ...customer }) => ({
        ...customer,
        orderCount: _count.orders,
      })),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
