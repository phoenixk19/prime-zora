import { getPublicCategories } from "@/lib/catalog-service";

export { normalizeCategorySlug } from "@/lib/category-normalization";

export type CatalogCategory = Awaited<
  ReturnType<typeof getPublicCategories>
>[number];

export async function getCatalogCategories(): Promise<CatalogCategory[]> {
  return getPublicCategories();
}
