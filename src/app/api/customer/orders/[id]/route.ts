import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireLiveBackend } from "@/lib/backend-mode";
import { serializeOrderPaymentMethod } from "@/lib/order-payment-method";
import { INPUT_LIMITS } from "@/lib/input-limits";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCustomerUser } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireLiveBackend();
    await enforceRateLimit(request, "customerData");
    const user = await getCustomerUser(request);
    const { id } = await params;
    if (!id || id.length > INPUT_LIMITS.order.id) {
      throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    }

    const { prisma } = await import("@/lib/prisma");
    const order = await prisma.order.findFirst({
      where: {
        id,
        customer: { authUserId: user.id },
      },
      select: {
        id: true,
        orderNumber: true,
        customerName: true,
        customerEmail: true,
        customerPhone: true,
        deliveryMethod: true,
        address: true,
        city: true,
        district: true,
        postalCode: true,
        subtotal: true,
        deliveryFee: true,
        total: true,
        paymentMethod: true,
        paymentStatus: true,
        paymentReference: true,
        receiptExpiresAt: true,
        status: true,
        createdAt: true,
        items: {
          select: {
            id: true,
            productId: true,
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
    if (!order) {
      throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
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
