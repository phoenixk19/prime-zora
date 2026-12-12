import { createClient, type User } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api-response";

function getSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new ApiError(
      503,
      "Customer authentication is not configured.",
      "CUSTOMER_AUTH_CONFIGURATION_INVALID"
    );
  }

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

export function getCustomerUser(request: NextRequest): Promise<User>;
export function getCustomerUser(
  request: NextRequest,
  required: true
): Promise<User>;
export function getCustomerUser(
  request: NextRequest,
  required: false
): Promise<User | null>;
export async function getCustomerUser(
  request: NextRequest,
  required = true
): Promise<User | null> {
  const authorization = request.headers.get("authorization");
  if (!authorization) {
    if (required) {
      throw new ApiError(401, "Sign in to continue.", "CUSTOMER_AUTH_REQUIRED");
    }
    return null;
  }

  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) {
    throw new ApiError(401, "Invalid customer session.", "CUSTOMER_SESSION_INVALID");
  }

  const { data, error } = await getSupabaseServerClient().auth.getUser(match[1]);
  if (error || !data.user) {
    throw new ApiError(401, "Customer session is invalid or expired.", "CUSTOMER_SESSION_INVALID");
  }

  return data.user;
}
