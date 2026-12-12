import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireLiveBackend } from "@/lib/backend-mode";
import { INPUT_LIMITS } from "@/lib/input-limits";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCustomerUser } from "@/lib/supabase-server";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateReviewBody(value: unknown) {
  if (
    !isRecord(value) ||
    typeof value.rating !== "number" ||
    !Number.isInteger(value.rating) ||
    value.rating < 1 ||
    value.rating > 5 ||
    typeof value.content !== "string"
  ) {
    throw new ApiError(400, "Provide a rating and review text.", "INVALID_REVIEW");
  }
  const content = value.content.trim();
  if (!content || content.length > 3_000) {
    throw new ApiError(
      400,
      "Review text must be between 1 and 3,000 characters.",
      "INVALID_REVIEW"
    );
  }
  return { rating: value.rating, content };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    requireLiveBackend();
    await enforceRateLimit(request, "publicCatalogIp");
    const { slug } = await params;
    if (
      !slug ||
      slug.length > INPUT_LIMITS.product.slug ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    ) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    const user = await getCustomerUser(request, false);
    const { prisma } = await import("@/lib/prisma");
    const product = await prisma.product.findFirst({
      where: { slug, isActive: true },
      select: { id: true, rating: true, reviews: true },
    });
    if (!product) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    const [reviews, customer] = await Promise.all([
      prisma.productReview.findMany({
        where: { productId: product.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          rating: true,
          body: true,
          createdAt: true,
          updatedAt: true,
          customer: { select: { name: true } },
        },
      }),
      user
        ? prisma.customer.findUnique({
            where: { authUserId: user.id },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    const ownReview = customer
      ? await prisma.productReview.findUnique({
          where: {
            productId_customerId: {
              productId: product.id,
              customerId: customer.id,
            },
          },
          select: { id: true },
        })
      : null;

    return Response.json({
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        content: review.body,
        customerName: review.customer.name || "Verified customer",
        createdAt: review.createdAt,
        updatedAt: review.updatedAt,
      })),
      summary: { rating: product.rating, reviewCount: product.reviews },
      hasOwnReview: Boolean(ownReview),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    await enforceRateLimit(request, "customerProductReview");
    const user = await getCustomerUser(request);
    await enforceRateLimit(request, "customerProductReview", user.email ?? user.id);
    if (!user.email) {
      throw new ApiError(
        400,
        "A verified account email is required to review a product.",
        "CUSTOMER_EMAIL_REQUIRED"
      );
    }
    const { slug } = await params;
    if (
      !slug ||
      slug.length > INPUT_LIMITS.product.slug ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    ) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }
    const body = validateReviewBody(await readJsonBody(request, 8 * 1024));

    const { prisma } = await import("@/lib/prisma");
    const product = await prisma.product.findFirst({
      where: { slug, isActive: true },
      select: { id: true },
    });
    if (!product) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    const review = await prisma.$transaction(
      async (transaction) => {
        const customer = await transaction.customer.findUnique({
          where: { authUserId: user.id },
          select: { id: true, name: true },
        });
        if (!customer) {
          throw new ApiError(
            403,
            "Place and complete an order while signed in before reviewing this product.",
            "VERIFIED_PURCHASE_REQUIRED"
          );
        }

        const verifiedPurchase = await transaction.order.findFirst({
          where: {
            customerId: customer.id,
            status: "COMPLETED",
            items: { some: { productId: product.id } },
          },
          select: { id: true },
        });
        if (!verifiedPurchase) {
          throw new ApiError(
            403,
            "A completed purchase is required to review this product.",
            "VERIFIED_PURCHASE_REQUIRED"
          );
        }

        const saved = await transaction.productReview.upsert({
          where: {
            productId_customerId: {
              productId: product.id,
              customerId: customer.id,
            },
          },
          update: { rating: body.rating, body: body.content },
          create: {
            productId: product.id,
            customerId: customer.id,
            rating: body.rating,
            body: body.content,
          },
          select: {
            id: true,
            rating: true,
            body: true,
            createdAt: true,
            updatedAt: true,
          },
        });
        const aggregate = await transaction.productReview.aggregate({
          where: { productId: product.id },
          _avg: { rating: true },
          _count: { _all: true },
        });
        await transaction.product.update({
          where: { id: product.id },
          data: {
            rating: Math.round((aggregate._avg.rating ?? 0) * 10) / 10,
            reviews: aggregate._count._all,
          },
        });
        return {
          review: {
            ...saved,
            customerName: customer.name || "Verified customer",
          },
          summary: {
            rating: Math.round((aggregate._avg.rating ?? 0) * 10) / 10,
            reviewCount: aggregate._count._all,
          },
        };
      },
      { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 }
    );

    return Response.json({
      review: {
        ...review.review,
        content: review.review.body,
      },
      summary: review.summary,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
