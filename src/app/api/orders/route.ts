import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  apiErrorResponse,
  readJsonBody,
  requireSameOrigin,
} from "@/lib/api-response";
import { requireLiveBackend } from "@/lib/backend-mode";
import { createCustomerOrder } from "@/lib/order-service";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCustomerUser } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    requireLiveBackend();
    requireSameOrigin(request);
    await enforceRateLimit(request, "checkoutIp");
    const body = await readJsonBody(request);
    const customerUser = await getCustomerUser(request, false);
    if (customerUser?.email) {
      await enforceRateLimit(request, "checkoutCustomer", customerUser.email);
    }

    const order = await createCustomerOrder(
      body,
      customerUser,
      request.headers.get("idempotency-key") ?? randomUUID()
    );
    return Response.json({ order }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
