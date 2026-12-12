import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { INPUT_LIMITS } from "@/lib/input-limits";
import { serializeOrderPaymentMethod } from "@/lib/order-payment-method";
import { PAGINATION_LIMITS, parsePagination } from "@/lib/pagination-limits";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "CANCELLED",
] as const;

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

    const search = (request.nextUrl.searchParams.get("q") ?? "").trim();
    const status = request.nextUrl.searchParams.get("status");
    if (
      search.length > INPUT_LIMITS.order.adminSearch ||
      (status !== null &&
        !(ORDER_STATUSES as readonly string[]).includes(status))
    ) {
      throw new ApiError(400, "Invalid order filter.", "INVALID_ORDER_FILTER");
    }

    const where = {
      ...(status ? { status: status as (typeof ORDER_STATUSES)[number] } : {}),
      ...(search
        ? {
            OR: [
              { orderNumber: { contains: search, mode: "insensitive" as const } },
              { customerName: { contains: search, mode: "insensitive" as const } },
              { customerEmail: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const { prisma } = await import("@/lib/prisma");
    const [orders, total] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          customerEmail: true,
          total: true,
          paymentMethod: true,
          paymentStatus: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.order.count({ where }),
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
