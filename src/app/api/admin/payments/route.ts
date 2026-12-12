import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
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
      PAGINATION_LIMITS.adminOrders
    );
    if (!pagination) {
      throw new ApiError(400, "Invalid pagination.", "INVALID_PAGINATION");
    }

    const { prisma } = await import("@/lib/prisma");
    const [payments, total] = await prisma.$transaction([
      prisma.order.findMany({
        where: {
          paymentMethod: "BANK",
          paymentStatus: "PAYMENT_VERIFICATION_PENDING",
        },
        orderBy: { receiptSubmittedAt: "asc" },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          customerEmail: true,
          total: true,
          paymentReference: true,
          paymentStatus: true,
          receiptSubmittedAt: true,
        },
      }),
      prisma.order.count({
        where: {
          paymentMethod: "BANK",
          paymentStatus: "PAYMENT_VERIFICATION_PENDING",
        },
      }),
    ]);

    return Response.json({
      payments,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
