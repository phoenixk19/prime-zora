import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError, readJsonBody, requireSameOrigin } from "@/lib/api-response";
import { requireAdmin } from "@/lib/admin-auth";
import { requireLiveBackend } from "@/lib/backend-mode";
import { INPUT_LIMITS } from "@/lib/input-limits";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  assertPrivatePaymentReceiptBucket,
  getPaymentReceiptStorage,
} from "@/lib/payment-receipt-storage";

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
    await enforceRateLimit(request, "adminPaymentReview");
    const { id } = await params;
    if (!id || id.length > INPUT_LIMITS.order.id) {
      throw new ApiError(404, "Payment not found.", "PAYMENT_NOT_FOUND");
    }

    const { prisma } = await import("@/lib/prisma");
    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        orderNumber: true,
        paymentMethod: true,
        paymentStatus: true,
        receiptPath: true,
        paymentReference: true,
        total: true,
      },
    });
    if (!order || order.paymentMethod !== "BANK") {
      throw new ApiError(404, "Payment not found.", "PAYMENT_NOT_FOUND");
    }

    let receiptUrl: string | null = null;
    if (order.receiptPath) {
      const { client, bucket } = getPaymentReceiptStorage();
      await assertPrivatePaymentReceiptBucket(client, bucket);
      const prefix = `${bucket}/`;
      if (!order.receiptPath.startsWith(prefix)) {
        throw new ApiError(
          500,
          "The stored receipt location is invalid.",
          "PAYMENT_RECEIPT_PATH_INVALID"
        );
      }
      const { data, error } = await client.storage
        .from(bucket)
        .createSignedUrl(order.receiptPath.slice(prefix.length), 5 * 60);
      if (error || !data?.signedUrl) {
        throw new ApiError(
          503,
          "The receipt could not be opened right now.",
          "PAYMENT_RECEIPT_UNAVAILABLE"
        );
      }
      receiptUrl = data.signedUrl;
    }

    return Response.json({
      payment: {
        orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus,
        paymentReference: order.paymentReference,
        total: order.total,
        receiptUrl,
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
    await enforceRateLimit(request, "adminPaymentReview");
    const { id } = await params;
    if (!id || id.length > INPUT_LIMITS.order.id) {
      throw new ApiError(404, "Payment not found.", "PAYMENT_NOT_FOUND");
    }

    const body = await readJsonBody(request, 8 * 1024);
    if (
      !isRecord(body) ||
      (body.status !== "PAID" && body.status !== "FAILED") ||
      (body.status === "PAID" &&
        (typeof body.bankTransactionId !== "string" ||
          !body.bankTransactionId.trim() ||
          body.bankTransactionId.trim().length > 100))
    ) {
      throw new ApiError(
        400,
        "Provide a valid payment decision and transaction reference when confirming payment.",
        "INVALID_PAYMENT_REVIEW"
      );
    }
    const nextStatus: "PAID" | "FAILED" =
      body.status === "PAID" ? "PAID" : "FAILED";
    const transactionReference =
      typeof body.bankTransactionId === "string"
        ? body.bankTransactionId.trim()
        : null;

    const { prisma } = await import("@/lib/prisma");
    const payment = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.order.findUnique({
        where: { id },
        select: {
          orderNumber: true,
          paymentMethod: true,
          paymentStatus: true,
          receiptPath: true,
        },
      });
      if (!existing || existing.paymentMethod !== "BANK") {
        throw new ApiError(404, "Payment not found.", "PAYMENT_NOT_FOUND");
      }
      if (
        existing.paymentStatus !== "PAYMENT_VERIFICATION_PENDING" ||
        !existing.receiptPath
      ) {
        throw new ApiError(
          409,
          "This payment is not awaiting receipt review.",
          "PAYMENT_NOT_REVIEWABLE"
        );
      }

      const update = await transaction.order.updateMany({
        where: {
          id,
          paymentMethod: "BANK",
          paymentStatus: "PAYMENT_VERIFICATION_PENDING",
          receiptPath: existing.receiptPath,
        },
        data: {
          paymentStatus: nextStatus,
          ...(nextStatus === "PAID"
            ? { bankTransactionId: transactionReference }
            : {}),
        },
      });
      if (update.count !== 1) {
        throw new ApiError(
          409,
          "This payment was already reviewed.",
          "PAYMENT_NOT_REVIEWABLE"
        );
      }
      const updated = await transaction.order.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          orderNumber: true,
          paymentStatus: true,
          bankTransactionId: true,
        },
      });
      await transaction.adminAuditLog.create({
        data: {
          actorEmail: admin.email,
          action: "PAYMENT_REVIEW",
          entity: "Order",
          entityId: id,
          details: {
            from: existing.paymentStatus,
            to: updated.paymentStatus,
            orderNumber: existing.orderNumber,
          },
        },
      });
      return updated;
    });
    return Response.json({ payment });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return Response.json(
        { error: "That bank transaction reference is already recorded.", code: "TRANSACTION_REFERENCE_CONFLICT" },
        { status: 409 }
      );
    }
    return apiErrorResponse(error);
  }
}
