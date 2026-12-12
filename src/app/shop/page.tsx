import { getCatalogCategories, normalizeCategorySlug } from "@/lib/categories";
import { getPublicCatalog } from "@/lib/catalog-service";
import { getStorefrontContent } from "@/lib/storefront-content-server";

import ShopClient from "./ShopClient";

export const dynamic = "force-dynamic";

export default async function ShopPage() {
  const [categories, content, catalog] = await Promise.all([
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
      sort: "newest",
      ids: [],
    }),
  ]);
  const productRecords = catalog.products;
  const brands = [...new Set(productRecords.map(({ brand }) => brand))].sort();

  return (
    <ShopClient
      products={productRecords}
      categories={categories.map((category) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
        image: category.image,
        productCategories: category.productCategories,
        productCount: productRecords.filter((product) =>
          category.productCategories.includes(
            normalizeCategorySlug(product.category)
          )
        ).length,
      }))}
      brands={brands}
      content={content.shop}
      hero={content.home.hero}
      categoryContent={content.home.categories}
    />
  );
}