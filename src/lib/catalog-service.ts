import { DEMO_PRODUCTS_SEED, DEMO_STATE } from "@/lib/demo-store";
import { getBackendMode } from "@/lib/backend-mode";
import { normalizeCategorySlug } from "@/lib/category-normalization";
import { toProductView } from "@/lib/product-view";
import type { Product } from "@/types/product";
import { PAGINATION_LIMITS, parsePagination } from "@/lib/pagination-limits";
import { INPUT_LIMITS, findOverLimitQueryParameter } from "@/lib/input-limits";

export type CatalogSort =
  | "featured"
  | "newest"
  | "price-low"
  | "price-high"
  | "rating";

export type CatalogQuery = {
  page: number;
  pageSize: number;
  search: string;
  category: string;
  brand: string;
  featured: boolean | null;
  inStock: boolean | null;
  sort: CatalogSort;
  ids: string[];
};

export type CatalogPage = {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
};

export function parseCatalogQuery(
  searchParams: URLSearchParams
): CatalogQuery | null {
  const overLimitParameter = findOverLimitQueryParameter(searchParams, {
    q: INPUT_LIMITS.catalog.search,
    category: INPUT_LIMITS.catalog.category,
    brand: INPUT_LIMITS.catalog.brand,
    featured: INPUT_LIMITS.catalog.featured,
    inStock: INPUT_LIMITS.catalog.inStock,
  });
  if (overLimitParameter) return null;

  const pagination = parsePagination(searchParams, PAGINATION_LIMITS.catalog);
  if (!pagination) return null;

  const featuredParam = searchParams.get("featured");
  const inStockParam = searchParams.get("inStock");
  if (
    (featuredParam !== null && !["true", "false"].includes(featuredParam)) ||
    (inStockParam !== null && !["true", "false"].includes(inStockParam))
  ) {
    return null;
  }

  const sortParam = searchParams.get("sort") ?? "featured";
  const sortOptions: readonly CatalogSort[] = [
    "featured",
    "newest",
    "price-low",
    "price-high",
    "rating",
  ];
  if (!sortOptions.includes(sortParam as CatalogSort)) return null;

  const idsParam = searchParams.get("ids") ?? "";
  const ids = idsParam ? idsParam.split(",").filter(Boolean) : [];
  if (ids.length > INPUT_LIMITS.checkout.itemLines || ids.some((id) =>
    id.length > INPUT_LIMITS.product.id
  )) {
    return null;
  }

  return {
    page: pagination.page,
    pageSize: pagination.pageSize,
    search: (searchParams.get("q") ?? "").trim(),
    category: (searchParams.get("category") ?? "").trim(),
    brand: (searchParams.get("brand") ?? "").trim(),
    featured: featuredParam === null ? null : featuredParam === "true",
    inStock: inStockParam === null ? null : inStockParam === "true",
    sort: sortParam as CatalogSort,
    ids,
  };
}

function filterDemoProducts(query: CatalogQuery): CatalogPage {
  const normalizedCategory = normalizeCategorySlug(query.category);
  const filtered = DEMO_PRODUCTS_SEED.filter((product) => {
    if (
      query.ids.length > 0 &&
      !query.ids.includes(product.id)
    ) {
      return false;
    }

    if (
      query.search &&
      !`${product.name} ${product.brand} ${product.category} ${product.description ?? ""}`
        .toLowerCase()
        .includes(query.search.toLowerCase())
    ) {
      return false;
    }

    if (
      query.category &&
      normalizeCategorySlug(product.category) !== normalizedCategory
    ) {
      return false;
    }
    if (query.brand && product.brand.toLowerCase() !== query.brand.toLowerCase()) {
      return false;
    }
    if (query.featured !== null && product.featured !== query.featured) {
      return false;
    }
    if (query.inStock !== null && product.inStock !== query.inStock) {
      return false;
    }
    return true;
  });

  const sorted = [...filtered];
  if (query.sort === "newest") {
    sorted.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  } else if (query.sort === "price-low") {
    sorted.sort((a, b) => a.price - b.price);
  } else if (query.sort === "price-high") {
    sorted.sort((a, b) => b.price - a.price);
  } else if (query.sort === "rating") {
    sorted.sort((a, b) => b.rating - a.rating);
  } else {
    sorted.sort(
      (a, b) =>
        Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
        (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
    );
  }

  const start = (query.page - 1) * query.pageSize;
  return {
    products: sorted.slice(start, start + query.pageSize),
    total: sorted.length,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getPublicCatalog(
  query: CatalogQuery
): Promise<CatalogPage> {
  if (getBackendMode() === "demo") {
    return filterDemoProducts(query);
  }

  const { prisma } = await import("@/lib/prisma");
  const where = {
    isActive: true,
    ...(query.ids.length > 0 ? { id: { in: query.ids } } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            { brand: { contains: query.search, mode: "insensitive" as const } },
            { category: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(query.category
      ? { category: { equals: query.category, mode: "insensitive" as const } }
      : {}),
    ...(query.brand
      ? { brand: { equals: query.brand, mode: "insensitive" as const } }
      : {}),
    ...(query.featured === null ? {} : { featured: query.featured }),
    ...(query.inStock === null
      ? {}
      : query.inStock
        ? { stockQuantity: { gt: 0 } }
        : { stockQuantity: 0 }),
  };

  const orderBy =
    query.sort === "newest"
      ? { createdAt: "desc" as const }
      : query.sort === "price-low"
        ? { price: "asc" as const }
        : query.sort === "price-high"
          ? { price: "desc" as const }
          : query.sort === "rating"
            ? { rating: "desc" as const }
            : [{ featured: "desc" as const }, { createdAt: "desc" as const }];

  const [records, total] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      orderBy,
      skip: query.ids.length > 0 ? 0 : (query.page - 1) * query.pageSize,
      take: query.ids.length > 0 ? query.ids.length : query.pageSize,
    }),
    prisma.product.count({ where }),
  ]);
  const products = records.map(toProductView);

  if (query.ids.length > 0) {
    const recordsById = new Map(products.map((product) => [product.id, product]));
    return {
      products: query.ids.flatMap((id) => {
        const product = recordsById.get(id);
        return product ? [product] : [];
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  return { products, total, page: query.page, pageSize: query.pageSize };
}

export async function getPublicProduct(slug: string): Promise<Product | null> {
  if (getBackendMode() === "demo") {
    return DEMO_PRODUCTS_SEED.find((product) => product.slug === slug) ?? null;
  }

  const { prisma } = await import("@/lib/prisma");
  const record = await prisma.product.findFirst({
    where: { slug, isActive: true },
  });
  return record ? toProductView(record) : null;
}

export async function getRelatedPublicProducts(
  product: Product,
  limit = 4
): Promise<Product[]> {
  if (getBackendMode() === "demo") {
    return DEMO_PRODUCTS_SEED.filter(
      (item) =>
        item.category === product.category &&
        item.id !== product.id &&
        item.inStock
    ).slice(0, limit);
  }

  const { prisma } = await import("@/lib/prisma");
  const records = await prisma.product.findMany({
    where: {
      isActive: true,
      id: { not: product.id },
      category: product.category,
      stockQuantity: { gt: 0 },
    },
    orderBy: [{ featured: "desc" }, { createdAt: "desc" }],
    take: limit,
  });
  return records.map(toProductView);
}

export async function getPublicCategories() {
  if (getBackendMode() === "demo") {
    return DEMO_STATE.categories
      .filter((category) => category.isActive)
      .map((category) => {
        const categoryKeys = new Set([
          normalizeCategorySlug(category.name),
          normalizeCategorySlug(category.slug),
        ]);
        return {
          id: category.id,
          name: category.name,
          slug: category.slug,
          image: category.image,
          productCategories: DEMO_PRODUCTS_SEED
            .map(({ category: productCategory }) => productCategory)
            .filter((productCategory) =>
              categoryKeys.has(normalizeCategorySlug(productCategory))
            ),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const { prisma } = await import("@/lib/prisma");
  const [categories, products] = await prisma.$transaction([
    prisma.category.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      select: { category: true },
    }),
  ]);

  return categories.map((category) => {
    const keys = new Set([
      normalizeCategorySlug(category.name),
      normalizeCategorySlug(category.slug),
    ]);
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      image: category.image,
      productCategories: products
        .map(({ category: productCategory }) => productCategory)
        .filter((productCategory) =>
          keys.has(normalizeCategorySlug(productCategory))
        ),
    };
  });
}
