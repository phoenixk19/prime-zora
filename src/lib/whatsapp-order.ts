export const BUSINESS_WHATSAPP_NUMBER = "94778782675";

export type WhatsAppOrderDetails = {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string | null;
  items: Array<{ name: string; quantity: number }>;
  total: number;
  deliveryMethod: "delivery" | "pickup";
};

export function createWhatsAppOrderMessage(order: WhatsAppOrderDetails): string {
  const deliveryMethod =
    order.deliveryMethod === "delivery" ? "Delivery" : "Pickup";
  const itemLines = order.items.map(
    (item) =>
      `- ${item.name.replace(/\s+/g, " ").trim().slice(0, 120)} x${item.quantity}`
  );

  return [
    "Hello Primezora, I just placed an order.",
    `Order number: ${order.orderNumber}`,
    `Name: ${order.customerName}`,
    `Phone: ${order.customerPhone}`,
    "Items:",
    ...itemLines,
    `Total: LKR ${order.total.toLocaleString("en-LK")}`,
    `Delivery: ${deliveryMethod}`,
    ...(order.deliveryAddress ? [`Address: ${order.deliveryAddress}`] : []),
  ].join("\n");
}

export function getWhatsAppOrderUrl(message: string): string {
  return `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
