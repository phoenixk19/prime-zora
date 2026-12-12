export type OrderPaymentMethodRecord = "COD" | "BANK" | "NONE";
export type OrderPaymentMethodResponse = "cod" | "bank" | "none";

export function serializeOrderPaymentMethod(
  method: OrderPaymentMethodRecord
): OrderPaymentMethodResponse {
  switch (method) {
    case "COD":
      return "cod";
    case "BANK":
      return "bank";
    case "NONE":
      return "none";
  }
}
