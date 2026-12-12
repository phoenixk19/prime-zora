import type { NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCustomerUser } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await enforceRateLimit(request, "customerData");
    const user = await getCustomerUser(request);
    return Response.json({
      customer: {
        id: user?.id,
        email: user?.email ?? null,
        name:
          typeof user?.user_metadata.name === "string"
            ? user.user_metadata.name
            : "",
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
