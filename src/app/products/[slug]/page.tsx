import { notFound } from "next/navigation";

import ProductDetailsClient from "@/components/products/ProductDetailsClient";
import {
  getPublicProduct,
  getRelatedPublicProducts,
} from "@/lib/catalog-service";

type ProductPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
}: ProductPageProps) {
  const { slug } = await params;

  const decodedSlug = decodeURIComponent(slug).trim();

  const product = await getPublicProduct(decodedSlug);
  if (!product) {
    notFound();
  }

  const relatedProducts = await getRelatedPublicProducts(product);

  return (
    <ProductDetailsClient
      product={product}
      relatedProducts={relatedProducts}
      initialReviews={[]}
      initialRating={product.rating}
      initialReviewCount={product.reviews}
    />
  );
}