import { ApiError } from "@/lib/api-response";

export type BackendMode = "demo" | "live";

export function getBackendMode(): BackendMode {
  const configuredMode = process.env.PRIMEZORA_BACKEND_MODE;

  if (configuredMode === "live") return "live";
  if (configuredMode === "demo" && process.env.NODE_ENV !== "production") {
    return "demo";
  }
  if (configuredMode === "demo") {
    throw new Error("Demo mode cannot be enabled in production.");
  }
  if (configuredMode !== undefined) {
    throw new Error("PRIMEZORA_BACKEND_MODE must be 'demo' or 'live'.");
  }

  return process.env.NODE_ENV === "production" ? "live" : "demo";
}

export function requireLiveBackend(): void {
  if (getBackendMode() !== "live") {
    throw new ApiError(
      503,
      "This action is unavailable while the storefront is in demo mode.",
      "BACKEND_DEMO_MODE"
    );
  }
}
