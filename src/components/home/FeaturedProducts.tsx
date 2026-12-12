import { getStorefrontContent } from "@/lib/storefront-content-server";
import { DEMO_PRODUCTS_SEED } from "@/lib/demo-store";
import FeaturedProductsTrack from "./FeaturedProductsTrack";

export async function FeaturedProducts() {
  const [content] = await Promise.all([getStorefrontContent()]);

  return (
    <FeaturedProductsTrack
      products={DEMO_PRODUCTS_SEED.filter((product) => product.featured)}
      content={content.home.featured}
    />
  );
}
