"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/client-api";

type PaymentRecord = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string | null;
  total: number;
  paymentReference: string | null;
  paymentStatus: string;
  receiptSubmittedAt: string | null;
};

function money(amount: number): string {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function PaymentReviewQueue() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [transactionReferences, setTransactionReferences] = useState<
    Record<string, string>
  >({});
  const [receiptUrls, setReceiptUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadPayments = useCallback(async () => {
    setError("");
    try {
      const result = await apiRequest<{ payments: PaymentRecord[] }>(
        "/api/admin/payments?page=1&pageSize=50",
        { cache: "no-store" }
      );
      setPayments(result.payments);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Payment records could not be loaded."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPayments();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadPayments]);

  async function loadReceipt(paymentId: string) {
    setError("");
    try {
      const result = await apiRequest<{
        payment: { receiptUrl: string | null };
      }>(`/api/admin/payments/${encodeURIComponent(paymentId)}`, {
        cache: "no-store",
      });
      const receiptUrl = result.payment.receiptUrl;
      if (!receiptUrl) {
        setError("This order does not have a receipt available.");
        return;
      }
      setReceiptUrls((current) => ({
        ...current,
        [paymentId]: receiptUrl,
      }));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "The receipt could not be opened."
      );
    }
  }

  async function reviewPayment(paymentId: string, status: "PAID" | "FAILED") {
    setError("");
    setNotice("");
    setSavingId(paymentId);
    try {
      await apiRequest(`/api/admin/payments/${encodeURIComponent(paymentId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          ...(status === "PAID"
            ? {
                bankTransactionId:
                  transactionReferences[paymentId]?.trim() ?? "",
              }
            : {}),
        }),
      });
      setNotice(
        status === "PAID"
          ? "Payment confirmed and recorded."
          : "Payment marked as failed. The customer may submit a new receipt."
      );
      setReceiptUrls((current) => {
        const next = { ...current };
        delete next[paymentId];
        return next;
      });
      await loadPayments();
    } catch (reviewError) {
      setError(
        reviewError instanceof Error
          ? reviewError.message
          : "Payment review could not be saved."
      );
    } finally {
      setSavingId("");
    }
  }

  return (
    <section className="rounded-xl border border-white/[0.075] bg-[#101010] p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-sans text-[12px] font-semibold text-white/85">
            Bank transfer receipts
          </h3>
          <p className="mt-1 text-[9px] text-white/32">
            Review receipt files before confirming a bank payment.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPayments()}
          className="rounded border border-white/10 px-3 py-1.5 text-[10px] text-white/60"
        >
          Refresh
        </button>
      </div>
      {error && <p role="alert" className="mb-3 text-xs text-rose-300">{error}</p>}
      {notice && <p role="status" className="mb-3 text-xs text-emerald-300">{notice}</p>}
      {loading ? (
        <p className="py-8 text-center text-xs text-white/40">Loading payment records...</p>
      ) : payments.length === 0 ? (
        <p className="py-8 text-center text-xs text-white/40">
          No bank transfers are awaiting review.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[11px]">
            <thead className="text-[9px] uppercase tracking-wider text-white/30">
              <tr>
                <th className="pb-3">Order</th>
                <th className="pb-3">Customer</th>
                <th className="pb-3">Amount</th>
                <th className="pb-3">Receipt</th>
                <th className="pb-3">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.065]">
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td className="py-3">
                    <p className="font-medium text-orange-300">{payment.orderNumber}</p>
                    <p className="mt-1 font-mono text-[9px] text-white/35">
                      {payment.paymentReference ?? "No reference"}
                    </p>
                  </td>
                  <td className="py-3 text-white/65">
                    {payment.customerName}
                    <p className="mt-1 text-[9px] text-white/35">
                      {payment.customerEmail ?? "No email"}
                    </p>
                  </td>
                  <td className="py-3 text-white/75">{money(payment.total)}</td>
                  <td className="py-3">
                    {receiptUrls[payment.id] ? (
                      <a
                        href={receiptUrls[payment.id]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-orange-300 underline"
                      >
                        Open receipt
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void loadReceipt(payment.id)}
                        className="text-orange-300 underline"
                      >
                        View receipt
                      </button>
                    )}
                  </td>
                  <td className="py-3">
                    <div className="flex flex-wrap gap-2">
                      <input
                        aria-label={`Bank transaction reference for ${payment.orderNumber}`}
                        value={transactionReferences[payment.id] ?? ""}
                        onChange={(event) =>
                          setTransactionReferences((current) => ({
                            ...current,
                            [payment.id]: event.target.value,
                          }))
                        }
                        placeholder="Transaction ID"
                        maxLength={100}
                        className="w-32 rounded border border-white/10 bg-black/20 px-2 py-1.5 text-[10px] outline-none focus:border-orange-500/40"
                      />
                      <button
                        type="button"
                        disabled={
                          savingId === payment.id ||
                          !transactionReferences[payment.id]?.trim()
                        }
                        onClick={() => void reviewPayment(payment.id, "PAID")}
                        className="rounded bg-emerald-500/15 px-2 py-1.5 text-[9px] text-emerald-300 disabled:opacity-40"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        disabled={savingId === payment.id}
                        onClick={() => void reviewPayment(payment.id, "FAILED")}
                        className="rounded bg-rose-500/10 px-2 py-1.5 text-[9px] text-rose-300 disabled:opacity-40"
                      >
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
