import type { Metadata } from "next";
import { connection } from "next/server";
import localFont from "next/font/local";
import { Footer } from "@/components/layout/Footer";
import { StorefrontChrome } from "@/components/layout/StorefrontChrome";
import { PointerTilt, ScrollMotion } from "@/components/animations/ScrollMotion";
import { CartProvider } from "@/context/CartContext";
import { WishlistProvider } from "@/context/WishlistContext";
import { getCatalogCategories } from "@/lib/categories";
import { getPublicCatalog } from "@/lib/catalog-service";
import {
  getStorefrontAnnouncements,
  getStorefrontContent,
} from "@/lib/storefront-content-server";


import "./globals.css";

import { Header } from "@/components/layout/Header";

const bodyFont = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-body",
});

const displayFont = localFont({
  src: "./fonts/orbitron-latin.woff2",
  weight: "400 900",
  style: "normal",
  display: "swap",
  variable: "--font-display",
});

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const content = await getStorefrontContent();

  return {
    title: content?.brand.name,
    description: content?.brand.description,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  const [categories, content, catalog, announcements] = await Promise.all([
    getCatalogCategories(),
    getStorefrontContent(),
    getPublicCatalog({
      page: 1,
      pageSize: 100,
      search: "",
      category: "",
      brand: "",
      featured: null,
      inStock: null,
      sort: "featured",
      ids: [],
    }),
    getStorefrontAnnouncements(),
  ]);

  return (
    <html lang="en" className={`${bodyFont.variable} ${displayFont.variable}`} suppressHydrationWarning>

      <body>
        <ScrollMotion />
        <PointerTilt />
        <CartProvider>
          <WishlistProvider>
            <StorefrontChrome
              header={
                <Header
                  brand={content?.brand ?? null}
                  navigation={content?.navigation ?? null}
                  searchPlaceholder={content?.search.inputPlaceholder ?? ""}
                  hasCustomerSession={false}
                  categories={categories.map(({ id, name, slug }) => ({
                    id,
                    name,
                    slug,
                  }))}
                  searchProducts={catalog.products.map(
                    ({ id, name, slug, brand, category, price }) => ({
                      id,
                      name,
                      slug,
                      brand,
                      category,
                      price,
                    })
                  )}
                />
              }
              footer={<Footer />}
              announcements={announcements}
            >
              {children}
            </StorefrontChrome>
          </WishlistProvider>
        </CartProvider>
      </body>

    </html>
  );
}