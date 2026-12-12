import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireLiveBackend } from "@/lib/backend-mode";
import { serializeOrderPaymentMethod } from "@/lib/order-payment-method";
import { PAGINATION_LIMITS, parsePagination } from "@/lib/pagination-limits";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCustomerUser } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    requireLiveBackend();
    await enforceRateLimit(request, "customerData");
    const user = await getCustomerUser(request);
    const pagination = parsePagination(
      request.nextUrl.searchParams,
      PAGINATION_LIMITS.customerOrders
    );
    if (!pagination) {
      throw new ApiError(400, "Invalid pagination.", "INVALID_PAGINATION");
    }

    const { prisma } = await import("@/lib/prisma");
    const customer = await prisma.customer.findUnique({
      where: { authUserId: user.id },
      select: { id: true },
    });
    if (!customer) {
      return Response.json({
        orders: [],
        total: 0,
        page: pagination.page,
        pageSize: pagination.pageSize,
      });
    }

    const [orders, total] = await prisma.$transaction([
      prisma.order.findMany({
        where: { customerId: customer.id },
        orderBy: { createdAt: "desc" },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentStatus: true,
          paymentMethod: true,
          total: true,
          createdAt: true,
          _count: { select: { items: true } },
        },
      }),
      prisma.order.count({ where: { customerId: customer.id } }),
    ]);

    return Response.json({
      orders: orders.map(({ paymentMethod, ...order }) => ({
        ...order,
        paymentMethod: serializeOrderPaymentMethod(paymentMethod),
      })),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
