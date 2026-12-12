import { NextResponse, type NextRequest } from "next/server";
import {
  apiErrorResponse,
  requireSameOrigin,
} from "@/lib/api-response";
import { clearAdminSessionCookie } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const response = NextResponse.json({ authenticated: false });
    clearAdminSessionCookie(response);
    return response;
  } catch (error) {
    return apiErrorResponse(error);
  }
}
