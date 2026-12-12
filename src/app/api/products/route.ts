import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { getPublicCatalog, parseCatalogQuery } from "@/lib/catalog-service";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await enforceRateLimit(request, "publicCatalogIp");
    const query = parseCatalogQuery(request.nextUrl.searchParams);
    if (!query) {
      throw new ApiError(400, "Invalid catalog query.", "INVALID_CATALOG_QUERY");
    }

    return Response.json(await getPublicCatalog(query));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
