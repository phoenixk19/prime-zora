"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getWhatsAppOrderUrl } from "@/lib/whatsapp-order";

type OrderConfirmation = {
  orderNumber: string;
  total: number;
  paymentMethod: "cod" | "bank" | "none";
  paymentReference: string | null;
  whatsappMessage?: string;
  bankTransfer: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    branch: string;
  } | null;
};

function isOrderConfirmation(value: unknown): value is OrderConfirmation {
  if (typeof value !== "object" || value === null) return false;
  const order = value as Partial<OrderConfirmation>;
  return (
    typeof order.orderNumber === "string" &&
    typeof order.total === "number" &&
    (order.paymentMethod === "cod" ||
      order.paymentMethod === "bank" ||
      order.paymentMethod === "none") &&
    (order.paymentReference === null ||
      typeof order.paymentReference === "string") &&
    (order.whatsappMessage === undefined ||
      typeof order.whatsappMessage === "string") &&
    (order.bankTransfer === null ||
      (typeof order.bankTransfer === "object" &&
        order.bankTransfer !== null &&
        typeof order.bankTransfer.bankName === "string" &&
        typeof order.bankTransfer.accountName === "string" &&
        typeof order.bankTransfer.accountNumber === "string" &&
        typeof order.bankTransfer.branch === "string"))
  );
}

export default function DemoOrderConfirmation({
  orderNumber,
  isLive = false,
}: {
  orderNumber: string;
  isLive?: boolean;
}) {
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);

  useEffect(() => {
    if (!orderNumber) return;
    try {
      const saved = window.sessionStorage.getItem(
        `primezora-order-confirmation:${orderNumber}`
      );
      if (!saved) return;
      const parsed: unknown = JSON.parse(saved);
      if (isOrderConfirmation(parsed) && parsed.orderNumber === orderNumber) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Session storage is only available after mount.
        setConfirmation(parsed);
      }
    } catch (error) {
      console.error("Could not load order confirmation details:", error);
    }
  }, [orderNumber]);

  const money = (amount: number) =>
    new Intl.NumberFormat("en-LK", {
      style: "currency",
      currency: "LKR",
      maximumFractionDigits: 0,
    }).format(amount);

  return (
    <main className="min-h-[65vh] bg-[#030505] px-4 py-20 text-center text-white/90">
      <p className="font-display text-[9px] uppercase tracking-[0.3em] text-orange-400">Primezora order</p>
      <h1 className="mt-4 font-display text-3xl font-bold uppercase sm:text-5xl">
        {orderNumber ? "Order received" : "No order details found"}
      </h1>
      <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-white/50">
        {!orderNumber
          ? "We couldn't find an order number. Please return to checkout and try again."
          : isLive || confirmation
            ? "Your order is recorded. Send the prepared WhatsApp message to confirm the details with the store. No payment was collected at checkout."
            : "This order is saved in this browser only. The store has not received it and no payment has been processed."}
      </p>
      {orderNumber && (
        <p className="mx-auto mt-8 inline-flex border border-orange-500/25 px-5 py-3 font-mono text-sm text-orange-300">
          {orderNumber}
        </p>
      )}
      {confirmation && (
        <section className="mx-auto mt-6 max-w-lg space-y-3 border border-white/10 p-5 text-left text-xs">
          <p className="flex justify-between gap-4 text-white/65">
            <span>Order total</span>
            <span>{money(confirmation.total)}</span>
          </p>
          <p className="flex justify-between gap-4 text-white/65">
            <span>Payment method</span>
            <span>
              {confirmation.paymentMethod === "none"
                ? "To be arranged on WhatsApp"
                : confirmation.paymentMethod === "cod"
                  ? "Cash on Delivery"
                  : "Bank Transfer"}
            </span>
          </p>
          {confirmation.paymentReference && (
            <p className="flex justify-between gap-4 text-white/65">
              <span>Payment reference</span>
              <span className="font-mono">{confirmation.paymentReference}</span>
            </p>
          )}
          {confirmation.bankTransfer && (
            <div className="border-t border-white/10 pt-3 text-white/55">
              <p>{confirmation.bankTransfer.bankName} · {confirmation.bankTransfer.branch}</p>
              <p className="mt-1">{confirmation.bankTransfer.accountName}</p>
              <p className="mt-1 font-mono">{confirmation.bankTransfer.accountNumber}</p>
              <p className="mt-3 text-white/35">
                Use the payment reference when making the transfer and keep your receipt. Payment is confirmed after manual verification.
              </p>
            </div>
          )}
        </section>
      )}
      {isLive && confirmation?.whatsappMessage && (
        <div className="mt-6">
          <a
            href={getWhatsAppOrderUrl(confirmation.whatsappMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex border border-emerald-500/40 px-5 py-3 text-xs font-bold text-emerald-300 hover:bg-emerald-500/10"
          >
            Continue in WhatsApp
          </a>
        </div>
      )}
      <div className="mt-8 flex justify-center gap-3">
        {orderNumber && (
          <Link
            href={`/track-order?order=${encodeURIComponent(orderNumber)}`}
            className="border border-white/15 px-4 py-3 text-xs hover:border-orange-400/50"
          >
            View order details
          </Link>
        )}
        <Link href="/shop" className="bg-orange-500 px-4 py-3 text-xs font-bold text-black">Continue shopping</Link>
      </div>
    </main>
  );
}
