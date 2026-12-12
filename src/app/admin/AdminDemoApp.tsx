"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Bell,
  Box,
  CalendarDays,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  Save,
  Search,
  Settings,
  ShoppingBag,
  Tag,
  X,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  DEMO_STATE,
  DEMO_STORAGE_KEY,
  type DemoCategory,
  type DemoState,
} from "@/lib/demo-store";
import type { Product } from "@/types/product";
import { apiRequest, ClientApiError } from "@/lib/client-api";
import PaymentReviewQueue from "@/components/admin/PaymentReviewQueue";
import { validateStorefrontContent } from "@/lib/storefront-content";

const navigation = [
  { title: "Dashboard", href: "/admin", icon: LayoutDashboard, key: "dashboard" },
  { title: "Orders", href: "/admin/orders", icon: ShoppingBag, key: "orders" },
  { title: "Payments", href: "/admin/payments", icon: CreditCard, key: "payments" },
  { title: "Products", href: "/admin/products", icon: Box, key: "products" },
  { title: "Inventory", href: "/admin/inventory", icon: Package, key: "inventory" },
  { title: "Customers", href: "/admin/customers", icon: Users, key: "customers" },
  { title: "Categories", href: "/admin/categories", icon: Tag, key: "categories" },
  { title: "Notifications", href: "/admin/notifications", icon: Bell, key: "notifications" },
  { title: "Storefront content", href: "/admin/content", icon: Settings, key: "content" },
];

const money = (amount: number) =>
  new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    maximumFractionDigits: 0,
  }).format(amount);

function getOrderPaymentLabel(paymentMethod: string): string {
  switch (paymentMethod.toLowerCase()) {
    case "none":
      return "To be arranged on WhatsApp";
    case "cod":
      return "Cash on Delivery";
    case "bank":
      return "Bank Transfer";
    case "card":
      return "Card (legacy)";
    default:
      return paymentMethod;
  }
}

function isDemoState(value: unknown): value is DemoState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<DemoState>;
  return (
    Array.isArray(state.products) &&
    Array.isArray(state.categories) &&
    Array.isArray(state.customers) &&
    Array.isArray(state.orders) &&
    Array.isArray(state.notifications) &&
    !!state.content &&
    typeof state.content === "object"
  );
}

export default function AdminDemoApp() {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<DemoState>(DEMO_STATE);
  const [loaded, setLoaded] = useState(false);
  const [backendMode, setBackendMode] = useState<
    "checking" | "demo" | "live" | "error"
  >("checking");
  const [authenticated, setAuthenticated] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [productForm, setProductForm] = useState({
    name: "",
    brand: "",
    category: "PC Components",
    price: "",
    stockQuantity: "10",
    image: "/products/ryzen.jfif",
    description: "",
  });
  const [categoryForm, setCategoryForm] = useState({ name: "", description: "" });
  const [contentDraft, setContentDraft] = useState("");

  useEffect(() => {
    let active = true;
    void apiRequest<{ mode: "demo" | "live" }>("/api/backend-mode", {
      cache: "no-store",
    })
      .then(async ({ mode }) => {
        if (!active) return;
        setBackendMode(mode);
        if (mode === "demo") return;
        try {
          const session = await apiRequest<{
            authenticated: boolean;
            email: string;
          }>("/api/auth/admin/session", { cache: "no-store" });
          if (active) {
            setAdminEmail(session.email);
            setAuthenticated(true);
          }
        } catch (error) {
          if (active && error instanceof ClientApiError && error.status === 401) {
            setAuthenticated(false);
          } else if (active) {
            setNotice(
              error instanceof Error
                ? error.message
                : "Could not verify the admin session."
            );
          }
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setBackendMode("error");
        setNotice(
          error instanceof Error
            ? error.message
            : "Could not determine backend mode."
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (backendMode !== "demo") return;
    try {
      const saved = window.localStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (isDemoState(parsed)) {
          // Hydrate storage after mount so server and initial client markup stay in sync.
          // eslint-disable-next-line react-hooks/set-state-in-effect -- Browser storage is only available after mount.
          setState({
            ...parsed,
            orders: parsed.orders.map((order) => ({
              ...order,
              orderNumber: order.orderNumber.replace(/^PZ-DEMO-/, "PZ-2026-"),
            })),
            notifications: parsed.notifications.map((notification) =>
              notification === "Welcome to the local demo admin."
                ? "Welcome to Primezora Store Management."
                : notification
            ),
          });
        }
      }
    } catch (error) {
      console.error("Could not load saved admin data:", error);
    }
    setLoaded(true);
  }, [backendMode]);

  useEffect(() => {
    if (!loaded || backendMode !== "demo") return;
    try {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.error("Could not save admin data:", error);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Surface storage errors in the admin UI.
      setNotice("Browser storage is unavailable; changes could not be saved.");
    }
  }, [backendMode, loaded, state]);

  useEffect(() => {
    if (backendMode !== "live" || !authenticated) return;
    let active = true;
    const query = "page=1&pageSize=100";
    void Promise.all([
      apiRequest<{ products: Product[] }>(`/api/admin/products?${query}`),
      apiRequest<{ categories: DemoCategory[] }>("/api/admin/categories"),
      apiRequest<{ orders: DemoState["orders"] }>(
        `/api/admin/orders?${query}`
      ),
      apiRequest<{
        customers: Array<{
          id: string;
          name: string;
          email: string;
          phone: string | null;
          city: string | null;
          orderCount: number;
        }>;
      }>("/api/admin/customers?page=1&pageSize=50"),
      apiRequest<{ content: DemoState["content"] }>(
        "/api/admin/storefront-content"
      ),
      apiRequest<{ announcements: string[] }>("/api/admin/announcements"),
    ])
      .then(([
        productsResponse,
        categoriesResponse,
        ordersResponse,
        customersResponse,
        contentResponse,
        announcementsResponse,
      ]) => {
        if (!active) return;
        setState((current) => ({
          ...current,
          products: productsResponse.products,
          categories: categoriesResponse.categories.map((category) => ({
            ...category,
            description: category.description ?? "",
            image: category.image ?? "",
          })),
          orders: ordersResponse.orders.map((order) => ({
            ...order,
            createdAt: String(order.createdAt),
          })),
          customers: customersResponse.customers.map((customer) => ({
            ...customer,
            phone: customer.phone ?? "",
            city: customer.city ?? "",
          })),
          content: contentResponse.content,
          notifications: announcementsResponse.announcements,
        }));
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (active) {
          setNotice(
            error instanceof Error
              ? error.message
              : "Could not load live admin data."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [authenticated, backendMode]);

  useEffect(() => {
    if (backendMode !== "live" || !authenticated) return;
    let active = true;
    let refreshing = false;
    const refreshOrders = async () => {
      if (refreshing || document.visibilityState === "hidden") return;
      refreshing = true;
      try {
        const response = await apiRequest<{ orders: DemoState["orders"] }>(
          "/api/admin/orders?page=1&pageSize=100",
          { cache: "no-store" }
        );
        if (active) {
          setState((current) => ({
            ...current,
            orders: response.orders.map((order) => ({
              ...order,
              createdAt: String(order.createdAt),
            })),
          }));
        }
      } catch (error) {
        if (active) {
          setNotice(
            error instanceof Error
              ? error.message
              : "Could not refresh recent orders."
          );
        }
      } finally {
        refreshing = false;
      }
    };
    const interval = window.setInterval(() => {
      void refreshOrders();
    }, 30_000);
    const handleFocus = () => {
      void refreshOrders();
    };
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [authenticated, backendMode]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Keep the editor draft aligned with restored content.
    setContentDraft(JSON.stringify(state.content, null, 2));
  }, [state.content]);

  useEffect(() => {
    if (backendMode === "live" && authenticated && pathname === "/admin/login") {
      router.replace("/admin");
    }
  }, [authenticated, backendMode, pathname, router]);

  const section = pathname.includes("/admin/orders")
    ? "orders"
    : pathname.includes("/admin/payments")
      ? "payments"
      : pathname.includes("/admin/products")
        ? "products"
        : pathname.includes("/admin/inventory")
          ? "inventory"
          : pathname.includes("/admin/customers")
            ? "customers"
            : pathname.includes("/admin/categories")
              ? "categories"
              : pathname.includes("/admin/notifications")
                ? "notifications"
                : pathname.includes("/admin/content")
                  ? "content"
                  : "dashboard";

  const currentProduct = useMemo(() => {
    const productId = pathname.match(/\/admin\/products\/([^/]+)/)?.[1];
    return productId && productId !== "new"
      ? state.products.find((product) => product.id === decodeURIComponent(productId))
      : undefined;
  }, [pathname, state.products]);

  const filteredProducts = state.products.filter((product) =>
    `${product.name} ${product.brand} ${product.category}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  const filteredOrders = state.orders.filter((order) =>
    `${order.orderNumber} ${order.customerName} ${order.customerEmail}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  const filteredCustomers = state.customers.filter((customer) =>
    `${customer.name} ${customer.email} ${customer.city}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const price = Number(productForm.price);
    const stockQuantity = Number(productForm.stockQuantity);
    if (!productForm.name.trim() || !Number.isFinite(price) || price < 0) {
      setNotice("Enter a product name and a valid price.");
      return;
    }
    const slug = productForm.name.trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const input = {
      name: productForm.name.trim(),
      slug,
      brand: productForm.brand.trim() || "Unbranded",
      category: productForm.category,
      description: productForm.description.trim(),
      price,
      oldPrice: null,
      rating: 0,
      reviews: 0,
      image: productForm.image.trim(),
      images: [productForm.image.trim()],
      badge: null,
      inStock: stockQuantity > 0,
      stockQuantity,
      featured: false,
    };
    if (backendMode === "live") {
      try {
        const { product } = await apiRequest<{ product: Product }>(
          "/api/admin/products",
          { method: "POST", body: JSON.stringify(input) }
        );
        setState((current) => ({
          ...current,
          products: [product, ...current.products],
        }));
        setProductForm({ name: "", brand: "", category: state.categories[0]?.name ?? "", price: "", stockQuantity: "10", image: "/products/ryzen.jfif", description: "" });
        setNotice("Product added.");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Product could not be saved.");
      }
      return;
    }

    const product: Product = {
      id: `demo-product-${Date.now()}`,
      ...input,
    };
    setState((current) => ({ ...current, products: [product, ...current.products] }));
    setProductForm({ name: "", brand: "", category: "PC Components", price: "", stockQuantity: "10", image: "/products/ryzen.jfif", description: "" });
    setNotice("Product added.");
  };

  const updateProduct = async (updated: Product) => {
    if (backendMode === "live") {
      try {
        const { product } = await apiRequest<{ product: Product }>(
          `/api/admin/products/${encodeURIComponent(updated.id)}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              name: updated.name,
              price: updated.price,
              stockQuantity: updated.stockQuantity,
              inStock: updated.inStock,
            }),
          }
        );
        setState((current) => ({
          ...current,
          products: current.products.map((item) =>
            item.id === product.id ? product : item
          ),
        }));
        setNotice("Product updated.");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Product could not be updated.");
      }
      return;
    }
    setState((current) => ({
      ...current,
      products: current.products.map((product) =>
        product.id === updated.id ? updated : product
      ),
    }));
    setNotice("Product updated.");
  };

  const updateStock = async (productId: string, value: string) => {
    const stockQuantity = Math.max(0, Number(value) || 0);
    if (backendMode === "live") {
      try {
        const { product } = await apiRequest<{ product: Product }>(
          `/api/admin/products/${encodeURIComponent(productId)}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              stockQuantity,
              inStock: stockQuantity > 0,
            }),
          }
        );
        setState((current) => ({
          ...current,
          products: current.products.map((item) =>
            item.id === product.id ? product : item
          ),
        }));
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Stock could not be updated.");
      }
      return;
    }
    setState((current) => ({
      ...current,
      products: current.products.map((product) =>
        product.id === productId
          ? { ...product, stockQuantity, inStock: stockQuantity > 0 }
          : product
      ),
    }));
  };

  const updateOrder = async (orderId: string, status: string) => {
    if (backendMode === "live") {
      try {
        const { order } = await apiRequest<{
          order: DemoState["orders"][number];
        }>(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
        setState((current) => ({
          ...current,
          orders: current.orders.map((item) =>
            item.id === order.id
              ? { ...item, status: order.status }
              : item
          ),
        }));
        setNotice("Order status updated.");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Order status could not be updated.");
      }
      return;
    }
    setState((current) => ({
      ...current,
      orders: current.orders.map((order) =>
        order.id === orderId ? { ...order, status } : order
      ),
    }));
  };

  const updateCategory = async (
    category: DemoCategory,
    patch: Partial<DemoCategory>
  ) => {
    if (backendMode === "live") {
      try {
        const { category: updated } = await apiRequest<{
          category: DemoCategory;
        }>(`/api/admin/categories/${encodeURIComponent(category.id)}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        setState((current) => ({
          ...current,
          categories: current.categories.map((item) =>
            item.id === category.id ? { ...item, ...updated } : item
          ),
        }));
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Category could not be updated.");
      }
      return;
    }
    setState((current) => ({
      ...current,
      categories: current.categories.map((item) =>
        item.id === category.id ? { ...item, ...patch } : item
      ),
    }));
  };

  const archiveCategory = async (category: DemoCategory) => {
    if (backendMode === "live") {
      try {
        const { category: updated } = await apiRequest<{
          category: DemoCategory;
        }>(`/api/admin/categories/${encodeURIComponent(category.id)}`, {
          method: "DELETE",
        });
        setState((current) => ({
          ...current,
          categories: current.categories.map((item) =>
            item.id === category.id ? { ...item, ...updated } : item
          ),
        }));
        setNotice("Category hidden from the storefront.");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Category could not be archived.");
      }
      return;
    }
    setState((current) => ({
      ...current,
      categories: current.categories.filter((item) => item.id !== category.id),
    }));
  };

  const addCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = categoryForm.name.trim();
    if (!name) return;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    if (backendMode === "live") {
      try {
        const { category } = await apiRequest<{ category: DemoCategory }>(
          "/api/admin/categories",
          {
            method: "POST",
            body: JSON.stringify({
              name,
              slug,
              description: categoryForm.description.trim(),
              image: null,
              isActive: true,
            }),
          }
        );
        setState((current) => ({
          ...current,
          categories: [...current.categories, {
            ...category,
            description: category.description ?? "",
            image: category.image ?? "",
          }],
        }));
        setCategoryForm({ name: "", description: "" });
        setNotice("Category added.");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Category could not be saved.");
      }
      return;
    }
    const category: DemoCategory = {
      id: `demo-category-${Date.now()}`,
      name,
      slug,
      description: categoryForm.description.trim(),
      image: "",
      isActive: true,
    };
    setState((current) => ({ ...current, categories: [...current.categories, category] }));
    setCategoryForm({ name: "", description: "" });
    setNotice("Category added.");
  };

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthLoading(true);
    setNotice("");
    try {
      await apiRequest<{ authenticated: boolean }>("/api/auth/admin/login", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const session = await apiRequest<{
        authenticated: boolean;
        email: string;
      }>("/api/auth/admin/session", { cache: "no-store" });
      setAdminEmail(session.email);
      setAuthenticated(true);
      setLoginPassword("");
      router.replace("/admin");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Admin sign-in failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = async () => {
    try {
      await apiRequest<{ authenticated: boolean }>("/api/auth/admin/logout", {
        method: "POST",
      });
      setAuthenticated(false);
      setAdminEmail("");
      router.replace("/admin/login");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sign out.");
    }
  };

  const saveAnnouncements = async (announcements: string[]): Promise<boolean> => {
    if (backendMode === "live") {
      try {
        const result = await apiRequest<{ announcements: string[] }>(
          "/api/admin/announcements",
          {
            method: "PUT",
            body: JSON.stringify({ announcements }),
          }
        );
        setState((current) => ({
          ...current,
          notifications: result.announcements,
        }));
        setNotice("Announcements updated.");
        return true;
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Announcement could not be saved.");
        return false;
      }
    }
    setState((current) => ({ ...current, notifications: announcements }));
    return true;
  };

  const addAnnouncement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form).get("message");
    if (typeof input !== "string" || !input.trim()) return;
    if (await saveAnnouncements([input.trim(), ...state.notifications])) {
      form.reset();
    }
  };

  const saveContent = async () => {
    try {
      const content: unknown = JSON.parse(contentDraft);
      if (!validateStorefrontContent(content)) {
        throw new Error("Storefront content has an invalid shape or unsafe URL.");
      }
      if (backendMode === "live") {
        const result = await apiRequest<{ content: DemoState["content"] }>(
          "/api/admin/storefront-content",
          { method: "PUT", body: JSON.stringify(content) }
        );
        setState((current) => ({ ...current, content: result.content }));
      } else {
        setState((current) => ({ ...current, content }));
      }
      setNotice("Storefront content saved.");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `Content was not saved: ${error.message}`
          : "Content was not saved."
      );
    }
  };

  const pageTitle = navigation.find((item) => item.key === section)?.title ?? "Dashboard";
  const orderId = pathname.match(/\/admin\/orders\/([^/]+)/)?.[1];
  const selectedOrder = orderId ? state.orders.find((order) => order.id === decodeURIComponent(orderId)) : undefined;
  const customerId = pathname.match(/\/admin\/customers\/([^/]+)/)?.[1];
  const selectedCustomer = customerId ? state.customers.find((customer) => customer.id === decodeURIComponent(customerId)) : undefined;
  const totalSales = state.orders
    .filter((order) => order.paymentStatus === "PAID")
    .reduce((sum, order) => sum + order.total, 0);
  const pendingOrders = state.orders.filter((order) => order.status === "PENDING").length;
  const lowStockProducts = state.products
    .filter((product) => (product.stockQuantity ?? 0) <= 5)
    .sort((left, right) => (left.stockQuantity ?? 0) - (right.stockQuantity ?? 0))
    .slice(0, 4);
  const latestOrderDate = state.orders.reduce((latest, order) => {
    const date = order.createdAt.slice(0, 10);
    return date > latest ? date : latest;
  }, "");
  const activityDays = latestOrderDate
    ? Array.from({ length: 7 }, (_, index) => {
        const date = new Date(`${latestOrderDate}T00:00:00.000Z`);
        date.setUTCDate(date.getUTCDate() - (6 - index));
        return date.toISOString().slice(0, 10);
      })
    : [];
  const salesByDay = activityDays.map((day) => ({
    day,
    total: state.orders
      .filter((order) => order.createdAt.slice(0, 10) === day && order.paymentStatus === "PAID")
      .reduce((sum, order) => sum + order.total, 0),
  }));
  const activityRevenue = salesByDay.reduce((sum, { total }) => sum + total, 0);
  const chartMaximum = Math.max(...salesByDay.map(({ total }) => total), 1);
  const chartPoints = salesByDay.map(({ total }, index) => ({
    x: salesByDay.length > 1 ? (index / (salesByDay.length - 1)) * 100 : 50,
    y: 90 - (total / chartMaximum) * 74,
  }));
  const chartLine = chartPoints.map(({ x, y }) => `${x},${y}`).join(" ");
  const chartArea = chartPoints.length
    ? `M ${chartPoints[0].x},100 L ${chartLine} L ${chartPoints[chartPoints.length - 1].x},100 Z`
    : "";
  const chartHasSales = salesByDay.some(({ total }) => total > 0);
  const orderStages = ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED"] as const;
  const orderStageCounts = orderStages.map((status) => ({
    status,
    count: state.orders.filter((order) => order.status === status).length,
  }));
  const largestOrderStage = Math.max(...orderStageCounts.map(({ count }) => count), 1);
  const sectionDescriptions: Record<string, string> = {
    dashboard: "Monitor sales, orders, inventory and customer activity.",
    products: "Manage your products, pricing and visibility.",
    inventory: "Keep stock levels accurate and up to date.",
    orders: "Review incoming orders and update their status.",
    payments: "Review payment methods and order totals.",
    customers: "View customer details and order history.",
    categories: "Organize products into clear storefront categories.",
    notifications: "Create and manage storefront announcements.",
    content: "Update the content displayed across your storefront.",
  };

  if (backendMode === "checking" || (backendMode === "demo" && !loaded)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#090909] px-4 text-sm text-white/60">
        Loading store management…
      </main>
    );
  }

  if (backendMode === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#090909] px-4 text-sm text-rose-300">
        {notice || "The backend mode could not be verified."}
      </main>
    );
  }

  if (backendMode === "live" && (!authenticated || pathname === "/admin/login")) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#090909] px-4 text-white">
        <form
          onSubmit={login}
          className="w-full max-w-sm space-y-4 rounded-xl border border-white/10 bg-[#101010] p-6"
        >
          <div>
            <p className="text-[9px] uppercase tracking-[0.2em] text-orange-400">Primezora</p>
            <h1 className="mt-2 text-xl font-semibold">Admin sign in</h1>
          </div>
          {notice && <p role="alert" className="text-xs text-rose-300">{notice}</p>}
          <Field label="Email">
            <input
              required
              type="email"
              autoComplete="username"
              value={loginEmail}
              onChange={(event) => setLoginEmail(event.target.value)}
            />
          </Field>
          <Field label="Password">
            <input
              required
              type="password"
              autoComplete="current-password"
              value={loginPassword}
              onChange={(event) => setLoginPassword(event.target.value)}
            />
          </Field>
          <button
            disabled={authLoading}
            className="w-full rounded-lg bg-orange-500 px-4 py-2.5 text-xs font-semibold text-black disabled:opacity-60"
          >
            {authLoading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </main>
    );
  }

  if (backendMode === "live" && !loaded) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#090909] px-4 text-sm text-white/60">
        {notice ? <p role="alert" className="text-rose-300">{notice}</p> : "Loading live store data…"}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded border border-white/15 px-3 py-2 text-xs text-white/70"
        >
          Retry
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#090909] text-white/90 [&_button]:!font-sans [&_h1]:!font-sans [&_h2]:!font-sans [&_h3]:!font-sans">
      <div className="min-h-screen md:grid md:grid-cols-[224px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)]">
        <aside className="hidden border-r border-white/[0.07] bg-[#070707] md:sticky md:top-0 md:flex md:h-screen md:flex-col">
          <Link href="/admin" aria-label="Primezora admin dashboard" className="flex h-[100px] flex-col justify-center gap-0 border-b border-white/[0.07] px-5 pt-3">
            <span className="relative block h-[54px] w-full overflow-hidden">
              <Image
                src={state.content.brand.logo || "/primezora%20new%20logo.png"}
                alt={state.content.brand.logoAlt || state.content.brand.name}
                fill
                sizes="(min-width: 1280px) 208px, 184px"
                unoptimized
                className="object-cover"
              />
            </span>
            <span className="ml-1 -mt-1 text-[9px] uppercase tracking-[0.19em] text-white/35">Store management</span>
          </Link>
          <div className="px-4 pt-7">
            <p className="mb-3 px-3 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/30">Workspace</p>
            <nav className="space-y-1">
              {navigation.map(({ title, href, icon: Icon, key }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={section === key ? "page" : undefined}
                  className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] transition ${
                    section === key
                      ? "bg-orange-500/[0.11] text-orange-300 shadow-[inset_2px_0_0_0_#f97316]"
                      : "text-white/50 hover:bg-white/[0.045] hover:text-white/90"
                  }`}
                >
                  <Icon size={16} strokeWidth={1.8} className={section === key ? "text-orange-400" : "text-white/35 group-hover:text-white/70"} />
                  {title}
                  {key === "orders" && state.orders.filter((order) => order.status === "PENDING").length > 0 && (
                    <span className="ml-auto rounded-full bg-orange-500/15 px-2 py-0.5 text-[9px] text-orange-300">{state.orders.filter((order) => order.status === "PENDING").length}</span>
                  )}
                </Link>
              ))}
            </nav>
          </div>
          <div className="mt-auto border-t border-white/[0.07] p-4">
            <button type="button" onClick={backendMode === "live" ? logout : undefined} className="mt-3 flex w-full items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-left">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-orange-300 to-orange-600 text-[10px] font-bold text-black">PZ</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-medium text-white/85">{backendMode === "live" ? adminEmail : "Primezora Admin"}</span>
                <span className="mt-0.5 block text-[9px] text-white/35">{backendMode === "live" ? "Sign out" : "Store owner"}</span>
              </span>
              {backendMode === "demo" && <ChevronDown size={13} className="text-white/35" />}
            </button>
          </div>
        </aside>

        <section className="min-w-0">
          <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-white/[0.07] bg-[#090909]/90 px-4 backdrop-blur-xl sm:px-7 md:px-6 xl:px-9">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((open) => !open)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.025] text-white/55 transition hover:text-white md:hidden"
              >
                {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
              </button>
              <Link href="/admin" className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500 font-display text-[11px] font-black text-[#090909] md:hidden">P</Link>
              <div>
                <p className="text-[9px] text-white/35">Store management <span className="px-1 text-white/20">/</span> <span className="text-white/65">{pageTitle}</span></p>
                <h1 className="mt-1 font-sans text-[13px] font-semibold text-white">{pageTitle}</h1>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <Link href="/" className="hidden h-9 items-center gap-2 rounded-lg border border-white/[0.09] px-3 text-[10px] font-medium text-white/60 transition hover:border-orange-500/35 hover:text-white sm:inline-flex">
                View storefront <ArrowUpRight size={13} />
              </Link>
              <button type="button" aria-label="Notifications" className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] text-white/55 transition hover:bg-white/[0.04] hover:text-white">
                <Bell size={16} />
                {state.notifications.length > 0 && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-orange-500 ring-2 ring-[#090909]" />}
              </button>
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-orange-500/25 bg-orange-500/10 text-[9px] font-bold text-orange-300">PZ</span>
            </div>
            {mobileMenuOpen && (
              <nav aria-label="Admin navigation" className="absolute inset-x-0 top-full grid grid-cols-2 gap-1 border-b border-white/[0.08] bg-[#0b0b0b] p-3 shadow-2xl md:hidden">
                {navigation.map(({ title, href, icon: Icon, key }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={section === key ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-3 text-[11px] ${
                      section === key ? "bg-orange-500/[0.12] text-orange-300" : "text-white/55 hover:bg-white/[0.04]"
                    }`}
                  >
                    <Icon size={15} />{title}
                    {key === "orders" && pendingOrders > 0 && <span className="ml-auto rounded-full bg-orange-500/15 px-2 py-0.5 text-[9px] text-orange-300">{pendingOrders}</span>}
                  </Link>
                ))}
              </nav>
            )}
          </header>

          <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-7 md:p-6 xl:p-9">
            <div className={`relative flex flex-wrap items-end justify-between gap-4 ${section === "dashboard" ? "overflow-hidden rounded-2xl border border-orange-500/[0.16] bg-[#11100e] p-5 sm:p-7" : ""}`}>
              {section === "dashboard" && <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(249,115,22,0.13),transparent_56%)]" />}
              <div>
                {section === "dashboard" && <p className="relative mb-2 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.19em] text-orange-400"><span className="h-1.5 w-1.5 rounded-full bg-orange-400 shadow-[0_0_10px_rgba(249,115,22,0.8)]" /> PRIMEZORA · STORE OVERVIEW</p>}
                <h2 className="relative font-sans text-[22px] font-semibold tracking-tight text-white sm:text-[28px]">
                  {selectedOrder ? selectedOrder.orderNumber : selectedCustomer ? selectedCustomer.name : section === "dashboard" ? "Your store at a glance" : pageTitle}
                </h2>
                <p className="relative mt-2 text-[11px] text-white/45">{sectionDescriptions[section]}</p>
              </div>
              <div className="relative flex items-center gap-2">
                {["products", "inventory", "orders", "customers"].includes(section) && (
                  <label className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.025] px-3 focus-within:border-orange-500/45">
                    <Search size={14} className="text-white/35" />
                    <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${section}...`} className="w-36 bg-transparent text-[11px] outline-none placeholder:text-white/30 sm:w-48" />
                  </label>
                )}
                {section === "dashboard" && (
                  <Link href="/admin/products/new" className="inline-flex h-9 items-center gap-2 rounded-lg bg-orange-500 px-3.5 text-[10px] font-semibold text-[#130900] shadow-[0_6px_22px_rgba(249,115,22,0.12)] transition hover:bg-orange-400">
                    <Plus size={14} /> Add product
                  </Link>
                )}
              </div>
            </div>

            {notice && <p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-[11px] text-emerald-300">{notice}</p>}

            {section === "dashboard" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <Metric label="Paid revenue" value={money(totalSales)} icon={<CreditCard size={16} />} detail={`${state.orders.filter((order) => order.paymentStatus === "PAID").length} completed payments`} accent="orange" />
                  <Metric label="Total orders" value={state.orders.length} icon={<ShoppingBag size={16} />} detail={`${pendingOrders} awaiting processing`} />
                  <Metric label="Products" value={state.products.length} icon={<Box size={16} />} detail={`${state.products.filter((product) => product.inStock).length} currently available`} />
                  <Metric label="Customers" value={state.customers.length} icon={<Users size={16} />} detail="Customer accounts" />
                </div>

                <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(270px,0.85fr)]">
                  <Panel title="Revenue overview" subtitle="Daily paid order value in the latest activity window" action={<span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-[9px] text-white/45"><CalendarDays size={12} /> 7-day window</span>}>
                    <div className="relative mt-2 h-[190px]">
                      {chartHasSales ? (
                        <>
                          <svg role="img" aria-label={`${money(activityRevenue)} paid revenue in the latest seven-day order window`} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                            <defs>
                              <linearGradient id="sales-area-fill" x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0%" stopColor="#f97316" stopOpacity="0.28" />
                                <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
                              </linearGradient>
                            </defs>
                            {[25, 50, 75].map((line) => <line key={line} x1="0" x2="100" y1={line} y2={line} stroke="rgba(255,255,255,0.08)" strokeDasharray="1 2" vectorEffect="non-scaling-stroke" />)}
                            <path d={chartArea} fill="url(#sales-area-fill)" />
                            <polyline points={chartLine} fill="none" stroke="#fb923c" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                            {chartPoints.map(({ x, y }, index) => <circle key={x} cx={x} cy={y} r={salesByDay[index].total ? 2 : 1.3} fill={salesByDay[index].total ? "#fdba74" : "#3b3937"} stroke="#101010" strokeWidth="1.5" vectorEffect="non-scaling-stroke"><title>{`${new Date(`${salesByDay[index].day}T00:00:00.000Z`).toLocaleDateString("en-LK", { day: "numeric", month: "short", timeZone: "UTC" })}: ${money(salesByDay[index].total)}`}</title></circle>)}
                          </svg>
                          <div className="absolute inset-x-0 bottom-0 flex justify-between text-[9px] text-white/35">
                            {salesByDay.map(({ day }) => <span key={day}>{new Date(`${day}T00:00:00.000Z`).toLocaleDateString("en-LK", { day: "numeric", month: "short", timeZone: "UTC" })}</span>)}
                          </div>
                        </>
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.09] text-center">
                          <TrendingUp size={18} className="mb-2 text-white/25" />
                          <p className="text-[11px] font-medium text-white/65">Sales activity will appear here</p>
                          <p className="mt-1 text-[9px] text-white/35">Completed payments are included in this chart.</p>
                        </div>
                      )}
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[10px]">
                      <span className="flex items-center gap-2 text-white/40"><span className="h-2 w-2 rounded-full bg-orange-400" /> Paid revenue</span>
                      <span className="font-medium text-white/75">{money(activityRevenue)} <span className="font-normal text-white/35">in this window</span></span>
                    </div>
                  </Panel>

                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
                    <Panel title="Order pipeline" subtitle="Orders by fulfillment status" action={<Link href="/admin/orders" className="text-[10px] font-medium text-orange-300 hover:text-orange-200">Manage <ArrowUpRight size={12} className="ml-1 inline" /></Link>}>
                      <div className="space-y-4">
                        {orderStageCounts.map(({ status, count }) => (
                          <div key={status}>
                            <div className="mb-1.5 flex items-center justify-between text-[9px]">
                              <span className="text-white/50">{status.charAt(0) + status.slice(1).toLowerCase()}</span>
                              <span className="font-medium text-white/75">{count}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                              <div className={`h-full rounded-full ${status === "PENDING" ? "bg-orange-400" : "bg-white/35"}`} style={{ width: `${count ? Math.max((count / largestOrderStage) * 100, 6) : 0}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[9px]">
                        <span className="text-white/35">Needs attention</span>
                        <span className="rounded-full bg-orange-500/[0.12] px-2 py-1 font-medium text-orange-300">{pendingOrders} pending</span>
                      </div>
                    </Panel>

                    <Panel title="Inventory watch" subtitle="Products with five or fewer units" action={<Link href="/admin/inventory" className="text-[10px] font-medium text-orange-300 hover:text-orange-200">Inventory <ArrowUpRight size={12} className="ml-1 inline" /></Link>}>
                      {lowStockProducts.length ? (
                        <div className="space-y-1">
                          {lowStockProducts.map((product) => {
                            const stock = product.stockQuantity ?? 0;
                            return (
                              <div key={product.id} className="flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-white/[0.025]">
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/15 bg-orange-500/[0.07] text-orange-300"><Package size={14} /></span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[10px] font-medium text-white/80">{product.name}</span>
                                  <span className="mt-1 block text-[9px] text-white/35">{product.category}</span>
                                </span>
                                <span className="rounded-md border border-orange-500/20 bg-orange-500/[0.07] px-2 py-1 text-[9px] font-medium text-orange-300">{stock} left</span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex min-h-[108px] items-center gap-3 rounded-lg bg-emerald-500/[0.035] px-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400"><Package size={16} /></span>
                          <span>
                            <span className="block text-[10px] font-medium text-white/70">All stock levels are healthy</span>
                            <span className="mt-1 block text-[9px] text-white/35">No products need a restock yet.</span>
                          </span>
                        </div>
                      )}
                    </Panel>
                  </div>
                </div>

                <Panel title="Recent orders" subtitle="Latest activity from your store" action={<Link href="/admin/orders" className="text-[10px] font-medium text-orange-300 hover:text-orange-200">View all orders <ArrowUpRight size={12} className="ml-1 inline" /></Link>}>
                  <OrderTable orders={state.orders.slice(0, 5)} onStatus={updateOrder} />
                </Panel>
              </>
            )}

            {section === "products" && (
              <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
                <Panel title={pathname.includes("/edit") && currentProduct ? `Edit ${currentProduct.name}` : "Product catalog"}>
                  {pathname.endsWith("/new") ? (
                    <ProductForm form={productForm} setForm={setProductForm} categories={state.categories} onSubmit={addProduct} />
                  ) : currentProduct && pathname.includes("/edit") ? (
                    <ProductEditor product={currentProduct} onSave={updateProduct} />
                  ) : (
                    <ProductTable products={filteredProducts} onStock={updateStock} />
                  )}
                  {!pathname.includes("/new") && !pathname.includes("/edit") && <Link href="/admin/products/new" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-500 px-3.5 py-2.5 text-[11px] font-semibold text-black"><Plus size={14} /> Add product</Link>}
                </Panel>
                <Panel title="Add product"><ProductForm form={productForm} setForm={setProductForm} categories={state.categories} onSubmit={addProduct} /></Panel>
              </div>
            )}

            {section === "inventory" && <Panel title="Stock management" subtitle="Update available quantities across the catalog"><ProductTable products={filteredProducts} onStock={updateStock} /></Panel>}

            {section === "orders" && <Panel title={selectedOrder ? "Order details" : "Orders"}>{selectedOrder ? <OrderDetail order={selectedOrder} onStatus={updateOrder} live={backendMode === "live"} /> : <OrderTable orders={filteredOrders} onStatus={updateOrder} live={backendMode === "live"} />}</Panel>}

            {section === "payments" && (backendMode === "live" ? <PaymentReviewQueue /> : <Panel title="Payment records" subtitle="Transaction status and payment methods"><OrderTable orders={state.orders} onStatus={updateOrder} showPayment /></Panel>)}

            {section === "customers" && <Panel title={selectedCustomer ? "Customer profile" : "Customers"}>{selectedCustomer ? <CustomerDetail customer={selectedCustomer} /> : <CustomerTable customers={filteredCustomers} />}</Panel>}

            {section === "categories" && <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]"><Panel title="Categories"><div className="divide-y divide-white/[0.07]">{state.categories.map((category) => <div key={category.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-[11px] font-medium text-white/85">{category.name}</p><p className="mt-1 text-[9px] text-white/35">/{category.slug} · {state.products.filter((product) => product.category === category.name).length} products</p></div><div className="flex gap-2"><button type="button" onClick={() => updateCategory(category, { isActive: !category.isActive })} className="rounded-md border border-white/[0.09] px-2 py-1 text-[9px] text-white/60">{category.isActive ? "Active" : "Hidden"}</button><button type="button" aria-label={`Delete ${category.name}`} onClick={() => archiveCategory(category)} className="rounded-md border border-rose-500/20 px-2 py-1 text-[9px] text-rose-300">Hide</button></div></div>)}</div></Panel><Panel title="Add category"><form onSubmit={addCategory} className="space-y-3"><Field label="Name"><input required value={categoryForm.name} onChange={(event) => setCategoryForm((current) => ({ ...current, name: event.target.value }))} /></Field><Field label="Description"><textarea rows={3} value={categoryForm.description} onChange={(event) => setCategoryForm((current) => ({ ...current, description: event.target.value }))} /></Field><SubmitButton>Add category</SubmitButton></form></Panel></div>}

            {section === "notifications" && <Panel title="Store announcements"><form onSubmit={addAnnouncement} className="mb-4 flex gap-2"><input name="message" required maxLength={300} placeholder="Write an announcement..." className="min-w-0 flex-1 rounded-lg border border-white/[0.09] bg-white/[0.025] px-3 py-2.5 text-[11px] outline-none placeholder:text-white/30" /><button className="rounded-lg bg-orange-500 px-3.5 py-2 text-[11px] font-semibold text-black">Add</button></form><div className="space-y-2">{state.notifications.map((item, index) => <div key={`${item}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] px-3 py-3 text-[11px]"><span>{item}</span><button type="button" onClick={() => void saveAnnouncements(state.notifications.filter((_, itemIndex) => itemIndex !== index))} className="text-rose-300">Remove</button></div>)}</div></Panel>}

            {section === "content" && <Panel title="Storefront content"><p className="mb-3 text-[10px] text-white/35">Changes will appear across the storefront.</p><textarea value={contentDraft} onChange={(event) => setContentDraft(event.target.value)} rows={25} className="w-full rounded-lg border border-white/[0.09] bg-white/[0.025] p-3 font-mono text-[11px] leading-5 text-white/80 outline-none focus:border-orange-500/50" /><button type="button" onClick={() => void saveContent()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-orange-500 px-3.5 py-2.5 text-[11px] font-semibold text-black"><Save size={14} /> Save content</button></Panel>}
          </div>
        </section>
      </div>
    </main>
  );
}

function Metric({ label, value, icon, detail, accent = false }: { label: string; value: string | number; icon: React.ReactNode; detail?: string; accent?: "orange" | false }) {
  return (
    <div className="rounded-xl border border-white/[0.075] bg-[#101010] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)] sm:p-5">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/38">{label}</span>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${accent === "orange" ? "bg-orange-500/[0.12] text-orange-400" : "bg-white/[0.055] text-white/55"}`}>{icon}</span>
      </div>
      <p className="mt-3 font-sans text-[22px] font-semibold tabular-nums tracking-tight text-white">{value}</p>
      {detail && <p className="mt-2 text-[9px] text-white/32">{detail}</p>}
    </div>
  );
}

function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/[0.075] bg-[#101010] p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-sans text-[12px] font-semibold text-white/85">{title}</h3>
          {subtitle && <p className="mt-1 text-[9px] text-white/32">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-[10px] text-white/45">{label}<div className="[&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-white/[0.09] [&_input]:bg-white/[0.025] [&_input]:px-3 [&_input]:py-2.5 [&_input]:text-[11px] [&_input]:text-white [&_input]:outline-none [&_input]:focus:border-orange-500/50 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-white/[0.09] [&_textarea]:bg-white/[0.025] [&_textarea]:px-3 [&_textarea]:py-2.5 [&_textarea]:text-[11px] [&_textarea]:text-white [&_textarea]:outline-none [&_textarea]:focus:border-orange-500/50 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-white/[0.09] [&_select]:bg-[#151515] [&_select]:px-3 [&_select]:py-2.5 [&_select]:text-[11px] [&_select]:text-white [&_select]:outline-none">{children}</div></label>;
}

function SubmitButton({ children }: { children: React.ReactNode }) {
  return <button className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-3.5 py-2.5 text-[11px] font-semibold text-black"><Save size={13} />{children}</button>;
}

function ProductForm({ form, setForm, categories, onSubmit }: { form: { name: string; brand: string; category: string; price: string; stockQuantity: string; image: string; description: string }; setForm: React.Dispatch<React.SetStateAction<typeof form>>; categories: DemoCategory[]; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const field = (name: keyof typeof form, label: string, type = "text") => <Field key={name} label={label}><input required={name === "name" || name === "price"} type={type} value={form[name]} onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))} /></Field>;
  return <form onSubmit={onSubmit} className="space-y-3">{field("name", "Product name")}{field("brand", "Brand")}<Field label="Category"><select value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} className="w-full rounded border border-sky-900 bg-[#020b16] px-3 py-2 text-xs text-white">{categories.map((category) => <option key={category.id}>{category.name}</option>)}</select></Field><div className="grid grid-cols-2 gap-3">{field("price", "Price (LKR)", "number")}{field("stockQuantity", "Stock", "number")}</div>{field("image", "Image path") }<Field label="Description"><textarea rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></Field><SubmitButton>Save product</SubmitButton></form>;
}

function ProductEditor({ product, onSave }: { product: Product; onSave: (product: Product) => void }) {
  const [name, setName] = useState(product.name);
  const [price, setPrice] = useState(String(product.price));
  const [stock, setStock] = useState(String(product.stockQuantity ?? 0));
  return <form onSubmit={(event) => { event.preventDefault(); onSave({ ...product, name, price: Number(price), stockQuantity: Number(stock), inStock: Number(stock) > 0 }); }} className="max-w-lg space-y-3"><Field label="Product name"><input value={name} onChange={(event) => setName(event.target.value)} /></Field><div className="grid grid-cols-2 gap-3"><Field label="Price (LKR)"><input type="number" value={price} onChange={(event) => setPrice(event.target.value)} /></Field><Field label="Stock"><input type="number" value={stock} onChange={(event) => setStock(event.target.value)} /></Field></div><SubmitButton>Save changes</SubmitButton></form>;
}

function ProductTable({ products, onStock }: { products: Product[]; onStock: (productId: string, value: string) => void }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-[11px]"><thead className="text-[9px] uppercase tracking-wider text-white/30"><tr><th className="pb-3">Product</th><th className="pb-3">Brand</th><th className="pb-3">Price</th><th className="pb-3">Stock</th><th className="pb-3">Edit</th></tr></thead><tbody className="divide-y divide-white/[0.065]">{products.map((product) => <tr key={product.id} className="group"><td className="py-3"><div className="flex items-center gap-3"><div className="relative h-10 w-10 overflow-hidden rounded-lg border border-white/[0.07] bg-black/20">{product.image && <Image src={product.image} alt="" fill sizes="40px" className="object-contain p-1" />}</div><div><p className="max-w-48 truncate font-medium text-white/80">{product.name}</p><p className="mt-1 text-[9px] text-white/35">{product.category}</p></div></div></td><td className="py-3 text-white/45">{product.brand}</td><td className="py-3 text-white/75">{money(product.price)}</td><td className="py-3"><StockInput key={`${product.id}-${product.stockQuantity ?? 0}`} product={product} onSave={onStock} /></td><td className="py-3"><Link href={`/admin/products/${encodeURIComponent(product.id)}/edit`} className="text-orange-300 hover:text-orange-200">Edit</Link></td></tr>)}</tbody></table>{products.length === 0 && <p className="py-8 text-center text-[11px] text-white/35">No products match this search.</p>}</div>;
}

function StockInput({ product, onSave }: { product: Product; onSave: (productId: string, value: string) => void }) {
  const [value, setValue] = useState(String(product.stockQuantity ?? 0));
  return <input aria-label={`Stock for ${product.name}`} type="number" min="0" value={value} onChange={(event) => setValue(event.target.value)} onBlur={() => { if (Number(value) !== (product.stockQuantity ?? 0)) onSave(product.id, value); }} className="w-16 rounded-md border border-white/[0.09] bg-white/[0.025] px-2 py-1.5 outline-none focus:border-orange-500/40" />;
}

function OrderTable({ orders, onStatus, showPayment = false, live = false }: { orders: DemoState["orders"]; onStatus: (orderId: string, status: string) => void; showPayment?: boolean; live?: boolean }) {
  const statuses = live
    ? ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "READY_FOR_PICKUP", "COMPLETED", "CANCELLED"]
    : ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];
  return <div className="overflow-x-auto"><table className="w-full min-w-[570px] text-left text-[11px]"><thead className="text-[9px] uppercase tracking-wider text-white/30"><tr><th className="pb-3">Order</th><th className="pb-3">Customer</th><th className="pb-3">Total</th>{showPayment && <th className="pb-3">Payment</th>}<th className="pb-3">Status</th></tr></thead><tbody className="divide-y divide-white/[0.065]">{orders.map((order) => <tr key={order.id}><td className="py-3"><Link href={`/admin/orders/${encodeURIComponent(order.id)}`} className="font-medium text-orange-300 hover:text-orange-200">{order.orderNumber}</Link></td><td className="py-3"><p className="text-white/75">{order.customerName}</p><p className="mt-1 text-[9px] text-white/35">{order.customerEmail}</p></td><td className="py-3 text-white/75">{money(order.total)}</td>{showPayment && <td className="py-3 text-white/45">{order.paymentStatus} · {getOrderPaymentLabel(order.paymentMethod)}</td>}<td className="py-3"><select value={order.status} onChange={(event) => onStatus(order.id, event.target.value)} className="rounded-md border border-white/[0.09] bg-[#151515] px-2 py-1.5 text-[9px] outline-none">{statuses.map((status) => <option key={status}>{status}</option>)}</select></td></tr>)}</tbody></table>{orders.length === 0 && <p className="py-8 text-center text-[11px] text-white/35">No orders found.</p>}</div>;
}

function OrderDetail({ order, onStatus, live = false }: { order: DemoState["orders"][number]; onStatus: (id: string, status: string) => void; live?: boolean }) {
  const statuses = live
    ? ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "READY_FOR_PICKUP", "COMPLETED", "CANCELLED"]
    : ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];
  return <div className="max-w-xl space-y-3 text-[11px]"><Detail label="Customer" value={`${order.customerName} · ${order.customerEmail}`} /><Detail label="Order total" value={money(order.total)} /><Detail label="Payment" value={getOrderPaymentLabel(order.paymentMethod)} />{order.paymentMethod.toLowerCase() !== "none" && <Detail label="Payment status" value={order.paymentStatus} />}<label className="flex items-center gap-3 text-white/40">Order status<select value={order.status} onChange={(event) => onStatus(order.id, event.target.value)} className="ml-auto rounded-md border border-white/[0.09] bg-[#151515] px-2.5 py-1.5 text-white">{statuses.map((status) => <option key={status}>{status}</option>)}</select></label></div>;
}

function CustomerTable({ customers }: { customers: DemoState["customers"] }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-[11px]"><thead className="text-[9px] uppercase tracking-wider text-white/30"><tr><th className="pb-3">Customer</th><th className="pb-3">Phone</th><th className="pb-3">City</th><th className="pb-3">Orders</th></tr></thead><tbody className="divide-y divide-white/[0.065]">{customers.map((customer) => <tr key={customer.id}><td className="py-3"><Link href={`/admin/customers/${encodeURIComponent(customer.id)}`} className="text-orange-300">{customer.name}</Link><p className="mt-1 text-[9px] text-white/35">{customer.email}</p></td><td className="py-3 text-white/55">{customer.phone}</td><td className="py-3 text-white/55">{customer.city}</td><td className="py-3 text-white/75">{customer.orderCount}</td></tr>)}</tbody></table></div>;
}

function CustomerDetail({ customer }: { customer: DemoState["customers"][number] }) {
  return <div className="max-w-lg space-y-3 text-[11px]"><Detail label="Email" value={customer.email} /><Detail label="Phone" value={customer.phone} /><Detail label="City" value={customer.city} /><Detail label="Orders" value={String(customer.orderCount)} /></div>;
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-wrap justify-between gap-2 border-b border-white/[0.07] py-2.5"><span className="text-white/35">{label}</span><span className="text-white/75">{value}</span></div>;
}
