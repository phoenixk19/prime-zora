import type { NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { getPublicCategories } from "@/lib/catalog-service";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await enforceRateLimit(request, "publicCatalogIp");
    return Response.json({ categories: await getPublicCategories() });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
