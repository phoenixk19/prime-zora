import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { serializeOrderPaymentMethod } from "@/lib/order-payment-method";
import type { OrderStatus } from "@/generated/prisma/enums";
import { INPUT_LIMITS } from "@/lib/input-limits";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "READY_FOR_PICKUP", "CANCELLED"],
  SHIPPED: ["COMPLETED"],
  READY_FOR_PICKUP: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};
const ORDER_STATUSES = new Set([
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "CANCELLED",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
    if (!id || id.length > INPUT_LIMITS.order.id) {
      throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    }

    const { prisma } = await import("@/lib/prisma");
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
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
    if (!id || id.length > INPUT_LIMITS.order.id) {
      throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    }
    const body = await readJsonBody(request, 8 * 1024);
    if (
      !isRecord(body) ||
      typeof body.status !== "string" ||
      !ORDER_STATUSES.has(body.status)
    ) {
      throw new ApiError(400, "Invalid order status.", "INVALID_ORDER_STATUS");
    }

    const { prisma } = await import("@/lib/prisma");
    const order = await prisma.$transaction(
      async (transaction) => {
        const existing = await transaction.order.findUnique({
          where: { id },
          include: { items: true },
        });
        if (!existing) {
          throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
        }

        const nextStatus = body.status as OrderStatus;
        if (!ALLOWED_TRANSITIONS[existing.status].includes(nextStatus)) {
          throw new ApiError(
            409,
            `Order cannot move from ${existing.status} to ${nextStatus}.`,
            "INVALID_ORDER_TRANSITION"
          );
        }
        if (
          (nextStatus === "SHIPPED" && existing.deliveryMethod !== "delivery") ||
          (nextStatus === "READY_FOR_PICKUP" &&
            existing.deliveryMethod !== "pickup")
        ) {
          throw new ApiError(
            400,
            "The selected status does not match the delivery method.",
            "INVALID_DELIVERY_STATUS"
          );
        }
        if (nextStatus === "CANCELLED" && existing.paymentStatus === "PAID") {
          throw new ApiError(
            409,
            "A paid order must be refunded before it can be cancelled.",
            "REFUND_REQUIRED"
          );
        }

        if (nextStatus === "CANCELLED") {
          for (const item of existing.items) {
            await transaction.product.updateMany({
              where: { id: item.productId },
              data: {
                stockQuantity: { increment: item.quantity },
                inStock: true,
              },
            });
          }
        }

        const updated = await transaction.order.update({
          where: { id },
          data: { status: nextStatus },
        });
        await transaction.orderStatusHistory.create({
          data: {
            orderId: id,
            fromStatus: existing.status,
            toStatus: nextStatus,
            actorEmail: admin.email,
          },
        });
        await transaction.adminAuditLog.create({
          data: {
            actorEmail: admin.email,
            action: "STATUS_CHANGE",
            entity: "Order",
            entityId: id,
            details: { from: existing.status, to: nextStatus },
          },
        });
        return updated;
      },
      { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 }
    );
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
