export class ClientApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

export async function apiRequest<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (
    typeof init?.body === "string" &&
    !headers.has("content-type")
  ) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(input, {
    ...init,
    credentials: "same-origin",
    headers,
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ClientApiError(
      "The server returned an invalid response.",
      response.status,
      "INVALID_SERVER_RESPONSE"
    );
  }

  if (!response.ok) {
    const error =
      typeof payload === "object" && payload !== null ? payload : null;
    const message =
      error && "error" in error && typeof error.error === "string"
        ? error.error
        : "The request could not be completed.";
    const code =
      error && "code" in error && typeof error.code === "string"
        ? error.code
        : "REQUEST_FAILED";
    throw new ClientApiError(message, response.status, code);
  }

  return payload as T;
}
