import { createClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api-response";
import type { SupabaseClient } from "@supabase/supabase-js";

export function getPaymentReceiptStorage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_PAYMENT_RECEIPTS_BUCKET?.trim();
  if (!url || !serviceRoleKey || !bucket) {
    throw new ApiError(
      503,
      "Private payment receipt storage is not configured.",
      "PAYMENT_RECEIPT_STORAGE_CONFIGURATION_INVALID"
    );
  }

  const client = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  return { client, bucket };
}

export async function assertPrivatePaymentReceiptBucket(
  client: SupabaseClient,
  bucketName: string
): Promise<void> {
  const { data, error } = await client.storage.getBucket(bucketName);
  if (error || !data) {
    throw new ApiError(
      503,
      "The private payment receipt bucket is unavailable.",
      "PAYMENT_RECEIPT_BUCKET_UNAVAILABLE"
    );
  }
  if (data.public) {
    throw new ApiError(
      503,
      "The payment receipt bucket must be private.",
      "PAYMENT_RECEIPT_BUCKET_NOT_PRIVATE"
    );
  }
}
