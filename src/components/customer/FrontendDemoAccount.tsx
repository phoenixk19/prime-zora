"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Heart,
  Package,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { useWishlist } from "@/context/WishlistContext";
import {
  DEMO_STORAGE_KEY,
  type DemoOrder,
  type DemoState,
} from "@/lib/demo-store";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { apiRequest } from "@/lib/client-api";

const CUSTOMER_KEY = "primezora-demo-customer";
const EMPTY_ORDERS: DemoState["orders"] = [];

type CustomerProfile = {
  name: string;
  email: string;
};

const ACCOUNT_LINKS = [
  ["Overview", "/account", "account"],
  ["Orders", "/account/orders", "orders"],
  ["Profile", "/account/profile", "profile"],
  ["Preferences", "/account/preferences", "preferences"],
  ["Notifications", "/account/notifications", "notifications"],
] as const;

function isDemoOrder(value: unknown): value is DemoOrder {
  if (!value || typeof value !== "object") return false;
  return (
    "id" in value &&
    typeof value.id === "string" &&
    "orderNumber" in value &&
    typeof value.orderNumber === "string" &&
    "customerName" in value &&
    typeof value.customerName === "string" &&
    "customerEmail" in value &&
    typeof value.customerEmail === "string" &&
    "total" in value &&
    typeof value.total === "number" &&
    "paymentMethod" in value &&
    typeof value.paymentMethod === "string" &&
    "paymentStatus" in value &&
    typeof value.paymentStatus === "string" &&
    "status" in value &&
    typeof value.status === "string" &&
    "createdAt" in value &&
    typeof value.createdAt === "string"
  );
}

export function FrontendDemoAccount() {
  const pathname = usePathname();
  const { itemCount } = useWishlist();
  const [customer, setCustomer] = useState<CustomerProfile>({
    name: "",
    email: "",
  });
  const [orders, setOrders] = useState<DemoState["orders"]>(EMPTY_ORDERS);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [liveBackend, setLiveBackend] = useState(false);
  const [liveSignedIn, setLiveSignedIn] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { mode } = await apiRequest<{ mode: "demo" | "live" }>(
          "/api/backend-mode",
          { cache: "no-store" }
        );
        if (!active) return;
        if (mode === "live") {
          setLiveBackend(true);
          const supabase = getSupabaseBrowserClient();
          const { data, error: sessionError } = await supabase.auth.getSession();
          if (sessionError) throw sessionError;
          if (!data.session) {
            setNotice("Sign in to view and manage your live account.");
            return;
          }
          const authorization = {
            Authorization: `Bearer ${data.session.access_token}`,
          };
          const [profileResult, ordersResult] = await Promise.all([
            apiRequest<{
              profile: { name: string; email: string | null };
            }>("/api/customer/profile", { headers: authorization }),
            apiRequest<{
              orders: Array<{
                id: string;
                orderNumber: string;
                status: string;
                paymentStatus: string;
                paymentMethod: string;
                total: number;
                createdAt: string;
              }>;
            }>("/api/customer/orders?page=1&pageSize=50", {
              headers: authorization,
            }),
          ]);
          if (active) {
            setCustomer({
              name: profileResult.profile.name,
              email: profileResult.profile.email ?? data.session.user.email ?? "",
            });
            setOrders(
              ordersResult.orders.map((order) => ({
                id: order.id,
                orderNumber: order.orderNumber,
                customerName: profileResult.profile.name,
                customerEmail:
                  profileResult.profile.email ?? data.session.user.email ?? "",
                total: order.total,
                paymentMethod: order.paymentMethod,
                paymentStatus: order.paymentStatus,
                status: order.status,
                createdAt: order.createdAt,
              }))
            );
            setLiveSignedIn(true);
          }
          return;
        }

        const savedCustomer = window.localStorage.getItem(CUSTOMER_KEY);
        if (savedCustomer) {
          const parsed: unknown = JSON.parse(savedCustomer);
          if (
            parsed &&
            typeof parsed === "object" &&
            "name" in parsed &&
            "email" in parsed
          ) {
            if (active) {
              setCustomer({
                name: String(parsed.name),
                email: String(parsed.email),
              });
            }
          }
        }

        const savedStore = window.localStorage.getItem(DEMO_STORAGE_KEY);
        if (savedStore) {
          const parsed: unknown = JSON.parse(savedStore);
          if (
            parsed &&
            typeof parsed === "object" &&
            "orders" in parsed &&
            Array.isArray(parsed.orders) &&
            active
          ) {
            setOrders(parsed.orders.filter(isDemoOrder));
          }
        }
      } catch (error) {
        console.error("Could not load account information:", error);
        if (active) {
          setNotice(
            error instanceof Error
              ? error.message
              : "Account information could not be loaded."
          );
        }
      } finally {
        if (active) setLoaded(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleProfileSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const profile = {
      name: String(data.get("name") ?? "").trim(),
      email: String(data.get("email") ?? "").trim(),
    };

    try {
      if (liveBackend) {
        if (!liveSignedIn) {
          setNotice("Sign in before saving your live profile.");
          return;
        }
        const session = await getSupabaseBrowserClient().auth.getSession();
        if (session.error || !session.data.session) {
          throw session.error ?? new Error("Your session expired. Sign in again.");
        }
        const { profile: savedProfile } = await apiRequest<{
          profile: { name: string; email: string | null };
        }>("/api/customer/profile", {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${session.data.session.access_token}`,
          },
          body: JSON.stringify({ name: profile.name }),
        });
        setCustomer({
          name: savedProfile.name,
          email: savedProfile.email ?? profile.email,
        });
        setNotice("Your profile has been updated.");
        return;
      }
      window.localStorage.setItem(CUSTOMER_KEY, JSON.stringify(profile));
      setCustomer(profile);
      setNotice("Your profile has been updated.");
    } catch (error) {
      console.error("Could not save account information:", error);
      setNotice("Your profile could not be saved. Please try again.");
    }
  };

  const section = pathname.startsWith("/account/orders")
    ? "orders"
    : pathname.startsWith("/account/profile")
      ? "profile"
      : pathname.startsWith("/account/preferences")
        ? "preferences"
        : pathname.startsWith("/account/notifications")
          ? "notifications"
          : "account";
  const customerOrders = customer.email
    ? orders.filter(
        (order) =>
          !["demo-order-1001", "demo-order-1002", "demo-order-1003"].includes(
            order.id
          ) &&
          order.customerEmail.toLowerCase() === customer.email.toLowerCase()
      )
    : [];
  const accountTitle =
    section === "orders"
      ? "My orders"
      : section === "profile"
        ? "Personal details"
        : section === "preferences"
          ? "Preferences"
          : section === "notifications"
            ? "Notifications"
            : customer.name
              ? `Welcome back, ${customer.name}`
              : "Your account";

  return (
    <main className="container-primezora min-h-[65vh] py-10 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="border-b border-white/10 pb-6">
          <p className="text-[9px] uppercase tracking-[0.2em] text-orange-400">
            Primezora account
          </p>
          <h1 className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">
            {accountTitle}
          </h1>
          <p className="mt-2 max-w-2xl text-xs leading-5 text-white/50">
            {loaded
              ? "Manage your orders, saved products, and account details."
              : "Loading your account..."}
          </p>
        </div>

        <nav
          aria-label="Account navigation"
          className="my-6 flex flex-wrap gap-2 text-xs"
        >
          {ACCOUNT_LINKS.map(([label, href, linkSection]) => (
            <Link
              key={href}
              href={href}
              aria-current={section === linkSection ? "page" : undefined}
              className={`rounded-md border px-3 py-2 transition ${
                section === linkSection
                  ? "border-orange-500/45 bg-orange-500/[0.08] text-orange-300"
                  : "border-white/10 text-white/65 hover:border-orange-500/40 hover:text-white"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>

        {section === "account" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <AccountCard
              href="/account/orders"
              icon={<Package size={18} />}
              label="My orders"
              value={customerOrders.length}
              description="View your order history"
            />
            <AccountCard
              href="/wishlist"
              icon={<Heart size={18} />}
              label="Saved items"
              value={itemCount}
              description="Products you've added to your wishlist"
            />
          </div>
        )}

        {section === "orders" && (
          liveBackend && !liveSignedIn ? (
            <EmptyState
              icon={<Package size={21} />}
              title="Sign in to view your orders"
              description="Your live order history is available after you sign in."
              href="/login"
              linkLabel="Sign in"
            />
          ) : customerOrders.length > 0 ? (
            <div className="space-y-2">
              {customerOrders.map((order) => (
                <Link
                  key={order.id}
                  href={`/track-order?order=${encodeURIComponent(order.orderNumber)}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.015] p-4 text-xs transition hover:border-orange-500/30"
                >
                  <span>
                    <strong className="text-white">{order.orderNumber}</strong>
                    <span className="ml-3 text-white/45">
                      {order.customerName}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 text-white/65">
                    {order.status} · LKR {order.total.toLocaleString("en-LK")}
                    <ArrowRight size={14} className="text-orange-400" />
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Package size={21} />}
              title="No orders yet"
              description="Your order history will appear here after you place an order."
              href="/shop"
              linkLabel="Explore the shop"
            />
          )
        )}

        {section === "profile" && (
          <form onSubmit={handleProfileSave} className="max-w-lg space-y-4">
            <label className="block text-xs text-white/65">
              Name
              <input
                name="name"
                required
                autoComplete="name"
                value={customer.name}
                onChange={(event) =>
                  setCustomer((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
                className="mt-2 block h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none transition focus:border-orange-500/50"
              />
            </label>
            <label className="block text-xs text-white/65">
              Email address
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                value={customer.email}
                readOnly={liveBackend}
                onChange={(event) =>
                  setCustomer((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
                className="mt-2 block h-11 w-full rounded-md border border-white/10 bg-black/30 px-3 text-sm text-white outline-none transition focus:border-orange-500/50"
              />
            </label>
            <button
              type="submit"
              className="min-h-10 rounded-md bg-orange-500 px-4 text-xs font-bold text-black transition hover:bg-orange-400"
            >
              Save changes
            </button>
          </form>
        )}

        {section === "preferences" && (
          <div className="rounded-lg border border-white/10 bg-white/[0.015] p-5">
            <h2 className="font-display text-sm font-semibold text-white/90">
              Shopping preferences
            </h2>
            <p className="mt-2 text-xs leading-5 text-white/50">
              Your preferred products and saved items are easy to find from your
              wishlist.
            </p>
            <Link
              href="/wishlist"
              className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-orange-300 transition hover:text-orange-200"
            >
              View saved items <ArrowRight size={14} />
            </Link>
          </div>
        )}

        {section === "notifications" && (
          <EmptyState
            icon={<Bell size={20} />}
            title="You're all caught up"
            description="New account updates will appear here."
            href="/shop"
            linkLabel="Continue shopping"
          />
        )}

        {notice && (
          <p role="status" className="mt-4 text-xs text-emerald-300">
            {notice}
          </p>
        )}
      </div>
    </main>
  );
}

function AccountCard({
  href,
  icon,
  label,
  value,
  description,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  value: string | number;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-lg border border-white/10 bg-white/[0.015] p-4 transition hover:border-orange-500/30 hover:bg-orange-500/[0.025]"
    >
      <div className="flex items-start justify-between gap-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-orange-500/20 bg-orange-500/[0.07] text-orange-300">
          {icon}
        </span>
        <ArrowRight
          size={15}
          className="text-white/35 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-orange-300"
        />
      </div>
      <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/55">
        {label}
      </p>
      <p className="mt-1 font-display text-2xl font-bold text-white">{value}</p>
      <p className="mt-1 text-xs text-white/45">{description}</p>
    </Link>
  );
}

function EmptyState({
  icon,
  title,
  description,
  href,
  linkLabel,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  href: string;
  linkLabel: string;
}) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center rounded-lg border border-dashed border-white/10 bg-white/[0.015] px-5 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-orange-500/20 bg-orange-500/[0.06] text-orange-300">
        {icon}
      </span>
      <h2 className="mt-4 font-display text-sm font-semibold text-white/90">
        {title}
      </h2>
      <p className="mt-2 max-w-md text-xs leading-5 text-white/50">
        {description}
      </p>
      <Link
        href={href}
        className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-orange-300 transition hover:text-orange-200"
      >
        {linkLabel} <ArrowRight size={14} />
      </Link>
    </div>
  );
}
