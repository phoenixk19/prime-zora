import type { NextRequest } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { getAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const session = getAdminSession(request);
    if (!session) {
      throw new ApiError(401, "Admin sign-in is required.", "ADMIN_AUTH_REQUIRED");
    }
    return Response.json({ authenticated: true, email: session.email });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
