import fs from "node:fs";
import { DEMO_PRODUCTS } from "../src/data/demo-products";
import { DEMO_STATE } from "../src/lib/demo-store";

function loadLocalEnv() {
  for (const path of [".env", ".env.local"]) {
    if (!fs.existsSync(path)) continue;

    for (const line of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
      const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
      if (!match || process.env[match[1]] !== undefined) continue;

      let value = match[2].trim();
      if (
        (value.startsWith("\"") && value.endsWith("\"")) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[match[1]] = value;
    }
  }
}

async function main() {
  loadLocalEnv();

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const { prisma } = await import("../src/lib/prisma");

  for (const category of DEMO_STATE.categories) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: {
        name: category.name,
        description: category.description ?? null,
        image: category.image ?? null,
        isActive: category.isActive,
      },
      create: {
        name: category.name,
        slug: category.slug,
        description: category.description ?? null,
        image: category.image ?? null,
        isActive: category.isActive,
      },
    });
  }

  for (const product of DEMO_PRODUCTS) {
    await prisma.product.upsert({
      where: { slug: product.slug },
      update: {
        name: product.name,
        brand: product.brand,
        category: product.category,
        description: product.description ?? null,
        price: product.price,
        oldPrice: product.oldPrice ?? null,
        rating: product.rating,
        reviews: product.reviews,
        image: product.image,
        images: product.images ?? [product.image],
        badge: product.badge ?? null,
        inStock: product.inStock,
        stockQuantity: product.stockQuantity ?? 0,
        featured: product.featured ?? false,
        specifications: product.specifications ?? undefined,
        isActive: true,
      },
      create: {
        name: product.name,
        slug: product.slug,
        brand: product.brand,
        category: product.category,
        description: product.description ?? null,
        price: product.price,
        oldPrice: product.oldPrice ?? null,
        rating: product.rating,
        reviews: product.reviews,
        image: product.image,
        images: product.images ?? [product.image],
        badge: product.badge ?? null,
        inStock: product.inStock,
        stockQuantity: product.stockQuantity ?? 0,
        featured: product.featured ?? false,
        specifications: product.specifications ?? undefined,
        isActive: true,
      },
    });
  }

  await prisma.$disconnect();

  console.log(
    `Seeded ${DEMO_STATE.categories.length} categories and ${DEMO_PRODUCTS.length} products.`
  );
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
