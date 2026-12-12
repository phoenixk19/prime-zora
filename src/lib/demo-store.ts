import storefrontData from "@/data/demo-storefront.json";
import { DEMO_PRODUCTS } from "@/data/demo-products";
import type { StorefrontContent } from "@/lib/storefront-content";
import type { Product } from "@/types/product";

export type DemoCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  isActive: boolean;
};

export type DemoCustomer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  orderCount: number;
};

export type DemoOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  total: number;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  createdAt: string;
};

export type DemoState = {
  products: Product[];
  categories: DemoCategory[];
  customers: DemoCustomer[];
  orders: DemoOrder[];
  content: StorefrontContent;
  notifications: string[];
};

export const DEMO_STORAGE_KEY = "primezora-demo-admin-v1";

export const DEMO_CONTENT = storefrontData as StorefrontContent;

export const DEMO_PRODUCTS_SEED: Product[] = DEMO_PRODUCTS;

export const DEMO_STATE: DemoState = {
  products: DEMO_PRODUCTS_SEED,
  categories: [
    { id: "category-components", name: "PC Components", slug: "pc-components", description: "Components to build and upgrade your PC.", image: "/products/ryzen.jfif", isActive: true },
    { id: "category-keyboards", name: "Keyboards", slug: "keyboards", description: "Mechanical and gaming keyboards.", image: "/products/keyboard.jfif", isActive: true },
    { id: "category-mice", name: "Mice", slug: "mice", description: "Precision gaming and productivity mice.", image: "/products/Ultra-Light%20RGB%20Gaming%20Mouse.jfif", isActive: true },
    { id: "category-gaming", name: "Gaming", slug: "gaming", description: "Gaming headsets and accessories.", image: "/products/headset.jfif", isActive: true },
  ],
  customers: [
    { id: "demo-customer-1", name: "Kasun Perera", email: "kasun@example.test", phone: "+94 77 123 4567", city: "Colombo", orderCount: 3 },
    { id: "demo-customer-2", name: "Nimali Silva", email: "nimali@example.test", phone: "+94 71 234 5678", city: "Kandy", orderCount: 2 },
    { id: "demo-customer-3", name: "Ravindu Fernando", email: "ravindu@example.test", phone: "+94 76 345 6789", city: "Galle", orderCount: 1 },
  ],
  orders: [
    { id: "demo-order-1003", orderNumber: "PZ-2026-1003", customerName: "Kasun Perera", customerEmail: "kasun@example.test", total: 124900, paymentMethod: "None", paymentStatus: "PENDING", status: "PENDING", createdAt: "2026-11-28T08:30:00.000Z" },
    { id: "demo-order-1002", orderNumber: "PZ-2026-1002", customerName: "Nimali Silva", customerEmail: "nimali@example.test", total: 46990, paymentMethod: "None", paymentStatus: "PENDING", status: "PROCESSING", createdAt: "2026-11-26T11:15:00.000Z" },
    { id: "demo-order-1001", orderNumber: "PZ-2026-1001", customerName: "Ravindu Fernando", customerEmail: "ravindu@example.test", total: 30800, paymentMethod: "None", paymentStatus: "PENDING", status: "SHIPPED", createdAt: "2026-11-24T05:10:00.000Z" },
  ],
  content: DEMO_CONTENT,
  notifications: ["Welcome to Primezora Store Management."],
};
