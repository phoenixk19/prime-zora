import { apiErrorResponse } from "@/lib/api-response";
import { getBackendMode } from "@/lib/backend-mode";

export const runtime = "nodejs";

export async function GET() {
  try {
    return Response.json({ mode: getBackendMode() });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
