import assert from "node:assert/strict";
import test from "node:test";
import { parseCheckoutInput } from "@/lib/checkout-validation";
import { validateCategoryInput } from "@/lib/category-validation";
import { validateProductInput } from "@/lib/product-validation";
import {
  BUSINESS_WHATSAPP_NUMBER,
  createWhatsAppOrderMessage,
  getWhatsAppOrderUrl,
} from "@/lib/whatsapp-order";
import { serializeOrderPaymentMethod } from "@/lib/order-payment-method";
import { isRateLimitExceeded } from "@/lib/rate-limit";
import { buildContentSecurityPolicy } from "@/lib/security-headers";

const productInput = {
  name: "Test Product",
  slug: "test-product",
  brand: "Example",
  category: "Components",
  description: "Test description",
  price: 2500,
  image: "/products/test.jpg",
  images: ["/products/test.jpg"],
  stockQuantity: 3,
};

test("product input rejects unsafe image schemes and network paths", () => {
  for (const image of ["javascript:alert(1)", "//example.test/image.jpg", "\\\\example.test\\image.jpg"]) {
    const result = validateProductInput({ ...productInput, image });
    assert.equal(result.success, false);
  }
});

test("product input accepts same-origin paths and HTTPS image URLs", () => {
  const result = validateProductInput({
    ...productInput,
    image: "https://images.example.test/product.jpg",
    images: ["/products/alternate.jpg"],
  });
  assert.equal(result.success, true);
});

test("category slugs must be normalized lowercase path segments", () => {
  assert.equal(
    validateCategoryInput({ name: "PC Components", slug: "pc-components" }).success,
    true
  );
  assert.equal(
    validateCategoryInput({ name: "PC Components", slug: "../products" }).success,
    false
  );
});

test("checkout ignores client price fields and merges duplicate product lines", () => {
  const order = parseCheckoutInput({
    customer: {
      firstName: "Ada",
      lastName: "Lovelace",
      phone: "0771234567",
      email: "ada@example.test",
      address: "1 Main Street",
      city: "Colombo",
      district: "Colombo",
      postalCode: "00100",
    },
    items: [
      { productId: "product-1", quantity: 1, price: 1 },
      { productId: "product-1", quantity: 2, price: 1 },
    ],
    deliveryMethod: "delivery",
  });

  assert.deepEqual(order.items, [{ productId: "product-1", quantity: 3 }]);
  assert.equal("price" in order.items[0], false);
});

test("checkout rejects payment method choices", () => {
  for (const paymentMethod of ["cod", "bank", "card"]) {
    assert.throws(
      () =>
        parseCheckoutInput({
          customer: {
            firstName: "Ada",
            lastName: "Lovelace",
            phone: "0771234567",
            email: "",
            address: "1 Main Street",
            city: "Colombo",
            district: "Colombo",
            postalCode: "00100",
          },
          items: [{ productId: "product-1", quantity: 1 }],
          deliveryMethod: "delivery",
          paymentMethod,
        }),
      /Payment methods are not available/
    );
  }
});

test("new orders serialize as having no selected payment method", () => {
  assert.equal(serializeOrderPaymentMethod("NONE"), "none");
  assert.equal(serializeOrderPaymentMethod("BANK"), "bank");
});

test("WhatsApp order message includes order summary and uses the business number", () => {
  const message = createWhatsAppOrderMessage({
    orderNumber: "PZ-12345678",
    customerName: "Ada Lovelace",
    customerPhone: "0771234567",
    deliveryAddress: "1 Main Street, Colombo, Colombo, 00100",
    items: [{ name: "Gaming GPU", quantity: 2 }],
    total: 25000,
    deliveryMethod: "delivery",
  });
  const url = new URL(getWhatsAppOrderUrl(message));

  assert.equal(url.hostname, "wa.me");
  assert.equal(url.pathname, `/${BUSINESS_WHATSAPP_NUMBER}`);
  assert.match(url.searchParams.get("text") ?? "", /PZ-12345678/);
  assert.match(url.searchParams.get("text") ?? "", /Gaming GPU x2/);
  assert.match(url.searchParams.get("text") ?? "", /Total: LKR 25,000/);
  assert.match(url.searchParams.get("text") ?? "", /Address: 1 Main Street/);
  assert.doesNotMatch(url.searchParams.get("text") ?? "", /Payment:/);
});

test("in-process rate limiting rejects requests at the policy limit", () => {
  const now = 1_000_000;
  assert.equal(isRateLimitExceeded([now - 10_000, now - 5_000], now, 3, 60_000), false);
  assert.equal(isRateLimitExceeded([now - 10_000, now - 5_000, now], now, 3, 60_000), true);
  assert.equal(isRateLimitExceeded([now - 120_000], now, 3, 60_000), false);
});

test("browser CSP permits Supabase authentication connections", () => {
  const policy = buildContentSecurityPolicy(false);
  assert.match(policy, /connect-src 'self' https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co/);
});
