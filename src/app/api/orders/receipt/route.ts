import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireLiveBackend } from "@/lib/backend-mode";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  assertPrivatePaymentReceiptBucket,
  getPaymentReceiptStorage,
} from "@/lib/payment-receipt-storage";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_RECEIPT_BYTES + 64 * 1024;

function isValidReceiptSignature(
  bytes: Uint8Array,
  contentType: string
): boolean {
  if (contentType === "application/pdf") {
    return Buffer.from(bytes.subarray(0, 5)).toString("ascii") === "%PDF-";
  }
  if (contentType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (contentType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return false;
}

export async function POST(request: NextRequest) {
  let uploadedPath: string | null = null;
  let bucketName: string | null = null;
  let storageClient: ReturnType<typeof getPaymentReceiptStorage>["client"] | null =
    null;

  try {
    requireLiveBackend();
    requireSameOrigin(request);
    await enforceRateLimit(request, "paymentReceiptUpload");
    if (
      !request.headers
        .get("content-type")
        ?.toLowerCase()
        .startsWith("multipart/form-data;")
    ) {
      throw new ApiError(
        415,
        "Content-Type must be multipart/form-data.",
        "UNSUPPORTED_MEDIA_TYPE"
      );
    }
    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      throw new ApiError(413, "Receipt file is too large.", "RECEIPT_TOO_LARGE");
    }

    const formData = await request.formData();
    const orderNumber = formData.get("orderNumber");
    const email = formData.get("email");
    const file = formData.get("file");
    if (
      typeof orderNumber !== "string" ||
      orderNumber.trim().length === 0 ||
      orderNumber.trim().length > 64 ||
      typeof email !== "string" ||
      email.trim().length === 0 ||
      email.trim().length > 254 ||
      !(file instanceof File)
    ) {
      throw new ApiError(400, "Provide valid order details and a receipt file.", "INVALID_RECEIPT");
    }
    if (file.size === 0 || file.size > MAX_RECEIPT_BYTES) {
      throw new ApiError(413, "Receipt file must be no larger than 4 MB.", "RECEIPT_TOO_LARGE");
    }

    const contentType = file.type.toLowerCase();
    const extensionByType: Record<string, string> = {
      "application/pdf": "pdf",
      "image/jpeg": "jpg",
      "image/png": "png",
    };
    const extension = extensionByType[contentType];
    if (!extension) {
      throw new ApiError(
        415,
        "Upload a PDF, JPEG, or PNG receipt.",
        "UNSUPPORTED_RECEIPT_TYPE"
      );
    }

    const { prisma } = await import("@/lib/prisma");
    const order = await prisma.order.findFirst({
      where: {
        orderNumber: orderNumber.trim().toUpperCase(),
        customerEmail: { equals: email.trim().toLowerCase(), mode: "insensitive" },
      },
      select: {
        id: true,
        paymentMethod: true,
        paymentStatus: true,
        receiptExpiresAt: true,
        receiptPath: true,
        status: true,
      },
    });
    if (!order) {
      throw new ApiError(404, "No order matched those details.", "ORDER_NOT_FOUND");
    }
    if (
      order.paymentMethod !== "BANK" ||
      order.paymentStatus === "PAID" ||
      order.paymentStatus === "REFUNDED" ||
      order.paymentStatus === "CANCELLED" ||
      order.status === "CANCELLED" ||
      !order.receiptExpiresAt ||
      order.receiptExpiresAt <= new Date()
    ) {
      throw new ApiError(
        409,
        "This order is not eligible for a receipt upload.",
        "RECEIPT_UPLOAD_UNAVAILABLE"
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isValidReceiptSignature(bytes, contentType)) {
      throw new ApiError(
        415,
        "The uploaded file does not match its declared file type.",
        "INVALID_RECEIPT_FILE"
      );
    }

    const storage = getPaymentReceiptStorage();
    storageClient = storage.client;
    bucketName = storage.bucket;
    await assertPrivatePaymentReceiptBucket(storage.client, storage.bucket);
    const receiptPath = `${order.id}/${randomUUID()}.${extension}`;
    uploadedPath = receiptPath;
    const { error: uploadError } = await storage.client.storage
      .from(storage.bucket)
      .upload(receiptPath, Buffer.from(bytes), {
        contentType,
        upsert: false,
      });
    if (uploadError) {
      uploadedPath = null;
      throw new ApiError(
        503,
        "The receipt could not be stored. Please try again later.",
        "RECEIPT_STORAGE_UNAVAILABLE"
      );
    }

    try {
      await prisma.$transaction(async (transaction) => {
        const updated = await transaction.order.updateMany({
          where: {
            id: order.id,
            paymentMethod: "BANK",
            paymentStatus: {
              in: ["PENDING", "FAILED", "PAYMENT_VERIFICATION_PENDING"],
            },
            status: { not: "CANCELLED" },
            receiptExpiresAt: { gt: new Date() },
          },
          data: {
            receiptPath: `${storage.bucket}/${receiptPath}`,
            receiptSubmittedAt: new Date(),
            paymentStatus: "PAYMENT_VERIFICATION_PENDING",
          },
        });
        if (updated.count !== 1) {
          throw new ApiError(
            409,
            "The order changed and can no longer accept this receipt.",
            "RECEIPT_UPLOAD_UNAVAILABLE"
          );
        }
      });
      uploadedPath = null;
    } catch (error) {
      const { error: cleanupError } = await storage.client.storage
        .from(storage.bucket)
        .remove([receiptPath]);
      if (cleanupError) {
        logger.error("Could not remove an unreferenced payment receipt", {
          orderId: order.id,
        });
      }
      uploadedPath = null;
      throw error;
    }

    if (order.receiptPath) {
      const previousPath = order.receiptPath.startsWith(`${storage.bucket}/`)
        ? order.receiptPath.slice(storage.bucket.length + 1)
        : null;
      if (previousPath) {
        const { error: removeError } = await storage.client.storage
          .from(storage.bucket)
          .remove([previousPath]);
        if (removeError) {
          logger.error("Could not remove a replaced payment receipt", {
            orderId: order.id,
          });
        }
      }
    }

    return Response.json({ submitted: true });
  } catch (error) {
    if (uploadedPath && storageClient && bucketName) {
      const { error: cleanupError } = await storageClient.storage
        .from(bucketName)
        .remove([uploadedPath]);
      if (cleanupError) {
        logger.error("Could not clean up an incomplete payment receipt upload");
      }
    }
    return apiErrorResponse(error);
  }
}
