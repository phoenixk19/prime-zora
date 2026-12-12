import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError, readJsonBody, requireSameOrigin } from "@/lib/api-response";
import { requireLiveBackend } from "@/lib/backend-mode";
import { serializeOrderPaymentMethod } from "@/lib/order-payment-method";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: NextRequest) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    await enforceRateLimit(request, "orderTrackingIp");
    const body = await readJsonBody(request, 8 * 1024);
    if (
      !isRecord(body) ||
      typeof body.orderNumber !== "string" ||
      body.orderNumber.trim().length > 64 ||
      typeof body.email !== "string" ||
      body.email.trim().length > 254
    ) {
      throw new ApiError(400, "Enter a valid order number and email.", "INVALID_TRACKING_REQUEST");
    }

    const orderNumber = body.orderNumber.trim().toUpperCase();
    const email = body.email.trim().toLowerCase();
    const { prisma } = await import("@/lib/prisma");
    const order = await prisma.order.findUnique({
      where: { orderNumber },
      select: {
        orderNumber: true,
        customerEmail: true,
        status: true,
        createdAt: true,
        paymentMethod: true,
        paymentStatus: true,
        paymentReference: true,
        receiptSubmittedAt: true,
        receiptExpiresAt: true,
        subtotal: true,
        deliveryFee: true,
        total: true,
        items: {
          select: {
            id: true,
            productName: true,
            productPrice: true,
            quantity: true,
          },
        },
        statusHistory: {
          select: {
            fromStatus: true,
            toStatus: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!order || order.customerEmail?.trim().toLowerCase() !== email) {
      throw new ApiError(404, "No order matched those details.", "ORDER_NOT_FOUND");
    }

    return Response.json({
      order: {
        ...order,
        paymentMethod: serializeOrderPaymentMethod(order.paymentMethod),
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
