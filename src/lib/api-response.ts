import { logger } from "@/lib/logger";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "REQUEST_FAILED",
    readonly headers?: HeadersInit
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function readJsonBody(
  request: Request,
  maximumBytes = 64 * 1024
): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "Content-Type must be application/json.", "UNSUPPORTED_MEDIA_TYPE");
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    throw new ApiError(413, "Request body is too large.", "BODY_TOO_LARGE");
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > maximumBytes) {
    throw new ApiError(413, "Request body is too large.", "BODY_TOO_LARGE");
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new ApiError(400, "Request body must contain valid JSON.", "INVALID_JSON");
  }
}

export function apiErrorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: error.headers }
    );
  }

  logger.error("Unhandled API route failure", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });

  return Response.json(
    { error: "An unexpected server error occurred.", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}

export function requireSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;

  let requestOrigin: string;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    throw new ApiError(400, "Invalid request origin.", "INVALID_ORIGIN");
  }

  if (origin !== requestOrigin) {
    throw new ApiError(403, "Cross-origin request rejected.", "CROSS_ORIGIN_REQUEST");
  }
}
