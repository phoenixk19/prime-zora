import { createHash, randomBytes, randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api-response";
import { OrderRequestError, parseCheckoutInput } from "@/lib/checkout-validation";
import { DELIVERY_FEE } from "@/lib/payment";
import { serializeOrderPaymentMethod } from "@/lib/order-payment-method";
import type { User } from "@supabase/supabase-js";

type CreatedOrder = {
  id: string;
  orderNumber: string;
  total: number;
  status: string;
  paymentMethod: "cod" | "bank" | "none";
  paymentStatus: string;
  paymentReference: string | null;
  receiptExpiresAt: string | null;
  bankTransfer: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    branch: string;
  } | null;
};

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

function toCreatedOrder(
  order: {
    id: string;
    orderNumber: string;
    total: number;
    status: string;
    paymentMethod: "COD" | "BANK" | "NONE";
    paymentStatus: string;
    paymentReference: string | null;
    receiptExpiresAt: Date | null;
  },
  bankTransfer: CreatedOrder["bankTransfer"]
): CreatedOrder {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    total: order.total,
    status: order.status,
    paymentMethod: serializeOrderPaymentMethod(order.paymentMethod),
    paymentStatus: order.paymentStatus,
    paymentReference: order.paymentReference,
    receiptExpiresAt: order.receiptExpiresAt?.toISOString() ?? null,
    bankTransfer,
  };
}

export async function createCustomerOrder(
  inputValue: unknown,
  customerUser: User | null,
  idempotencyHeader: string | null
): Promise<CreatedOrder> {
  let input;
  try {
    input = parseCheckoutInput(inputValue);
  } catch (error) {
    if (error instanceof OrderRequestError) {
      throw new ApiError(error.status, error.message, "INVALID_ORDER");
    }
    throw error;
  }

  const idempotencyKey = idempotencyHeader?.trim() || randomUUID();
  if (
    idempotencyKey.length > 128 ||
    !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)
  ) {
    throw new ApiError(400, "Invalid idempotency key.", "INVALID_IDEMPOTENCY_KEY");
  }

  const idempotencyHash = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  const { prisma } = await import("@/lib/prisma");
  const previousOrder = await prisma.order.findUnique({
    where: { idempotencyKey },
  });
  if (previousOrder) {
    if (previousOrder.idempotencyHash !== idempotencyHash) {
      throw new ApiError(
        409,
        "This checkout request was already used with different details.",
        "IDEMPOTENCY_KEY_REUSED"
      );
    }
    return toCreatedOrder(previousOrder, null);
  }

  const orderNumber = `PZ-${new Date().getUTCFullYear()}-${randomBytes(6)
    .toString("hex")
    .toUpperCase()}`;
  let subtotal = 0;
  const lineItems: Array<{
    productId: string;
    productName: string;
    productPrice: number;
    quantity: number;
  }> = [];
  const productPrices = new Map<string, number>();
  for (const item of input.items) {
    const product = await prisma.product.findFirst({
      where: { id: item.productId, isActive: true, inStock: true },
      select: { id: true, name: true, price: true },
    });
    if (!product) {
      throw new ApiError(
        409,
        "A product in your cart is no longer available.",
        "PRODUCT_UNAVAILABLE"
      );
    }
    const lineTotal = product.price * item.quantity;
    subtotal += lineTotal;
    if (
      !Number.isSafeInteger(lineTotal) ||
      !Number.isSafeInteger(subtotal) ||
      subtotal > 2_147_483_647
    ) {
      throw new ApiError(400, "Order total is too large.", "ORDER_TOTAL_TOO_LARGE");
    }
    lineItems.push({
      productId: product.id,
      productName: product.name,
      productPrice: product.price,
      quantity: item.quantity,
    });
    productPrices.set(product.id, product.price);
  }

  const deliveryFee = input.deliveryMethod === "delivery" ? DELIVERY_FEE : 0;
  const total = subtotal + deliveryFee;
  if (!Number.isSafeInteger(total) || total > 2_147_483_647) {
    throw new ApiError(400, "Order total is too large.", "ORDER_TOTAL_TOO_LARGE");
  }

  const customerName =
    `${input.customer.firstName} ${input.customer.lastName}`.trim();
  const customerEmail = input.customer.email ?? customerUser?.email ?? null;

  try {
    const order = await prisma.$transaction(
      async (transaction) => {
        let customerId: string | undefined;
        if (customerUser && customerEmail) {
          const customer = await transaction.customer.upsert({
            where: { authUserId: customerUser.id },
            update: {
              name: customerName,
              email: customerEmail,
              phone: input.customer.phone,
              address: input.customer.address || null,
              city: input.customer.city || null,
              district: input.customer.district || null,
              postalCode: input.customer.postalCode || null,
            },
            create: {
              authUserId: customerUser.id,
              name: customerName,
              email: customerEmail,
              phone: input.customer.phone,
              address: input.customer.address || null,
              city: input.customer.city || null,
              district: input.customer.district || null,
              postalCode: input.customer.postalCode || null,
            },
            select: { id: true },
          });
          customerId = customer.id;
        }

        for (const item of input.items) {
          const expectedPrice = productPrices.get(item.productId);
          if (expectedPrice === undefined) {
            throw new ApiError(
              500,
              "Order product data could not be verified.",
              "ORDER_PRODUCT_DATA_INVALID"
            );
          }
          const update = await transaction.product.updateMany({
            where: {
              id: item.productId,
              isActive: true,
              inStock: true,
              price: expectedPrice,
              stockQuantity: { gte: item.quantity },
            },
            data: { stockQuantity: { decrement: item.quantity } },
          });
          if (update.count !== 1) {
            throw new ApiError(
              409,
              "Stock changed while placing your order. Please review your cart.",
              "INSUFFICIENT_STOCK"
            );
          }

          await transaction.product.updateMany({
            where: { id: item.productId, stockQuantity: 0 },
            data: { inStock: false },
          });
        }

        return transaction.order.create({
          data: {
            orderNumber,
            customerId,
            customerName,
            customerEmail,
            customerPhone: input.customer.phone,
            deliveryMethod: input.deliveryMethod,
            address: input.customer.address || null,
            city: input.customer.city || null,
            district: input.customer.district || null,
            postalCode: input.customer.postalCode || null,
            subtotal,
            deliveryFee,
            total,
            paymentMethod: "NONE",
            paymentReference: null,
            receiptExpiresAt: null,
            idempotencyKey,
            idempotencyHash,
            items: { create: lineItems },
            statusHistory: {
              create: { toStatus: "PENDING" },
            },
          },
          select: {
            id: true,
            orderNumber: true,
            total: true,
            status: true,
            paymentMethod: true,
            paymentStatus: true,
            paymentReference: true,
            receiptExpiresAt: true,
          },
        });
      },
      { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 }
    );

    return toCreatedOrder(order, null);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const existing = await prisma.order.findUnique({
        where: { idempotencyKey },
      });
      if (existing?.idempotencyHash === idempotencyHash) {
        return toCreatedOrder(existing, null);
      }
      if (existing) {
        throw new ApiError(
          409,
          "This checkout request was already used with different details.",
          "IDEMPOTENCY_KEY_REUSED"
        );
      }
      throw new ApiError(
        409,
        "Order identifiers conflicted. Please retry checkout.",
        "ORDER_CONFLICT"
      );
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034"
    ) {
      throw new ApiError(
        409,
        "Stock changed while placing your order. Please review your cart.",
        "INVENTORY_CONFLICT"
      );
    }
    throw error;
  }
}
