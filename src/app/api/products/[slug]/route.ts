import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import {
  getPublicProduct,
  getRelatedPublicProducts,
} from "@/lib/catalog-service";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    await enforceRateLimit(request, "publicCatalogIp");
    const { slug } = await params;
    if (!slug || slug.length > 200) {
      throw new ApiError(400, "Invalid product slug.", "INVALID_PRODUCT_SLUG");
    }

    const product = await getPublicProduct(decodeURIComponent(slug));
    if (!product) {
      throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    }

    const relatedProducts = await getRelatedPublicProducts(product);
    return Response.json({ product, relatedProducts });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
