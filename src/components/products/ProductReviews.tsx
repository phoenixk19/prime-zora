"use client";

import { Star } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { apiRequest, ClientApiError } from "@/lib/client-api";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

export type ProductReviewView = {
  id: string;
  rating: number;
  content: string;
  customerName: string;
  createdAt: string;
  updatedAt: string;
};

type ProductReviewsProps = {
  slug: string;
  initialReviews: ProductReviewView[];
  initialRating: number;
  initialReviewCount: number;
  onSummaryChange: (rating: number, reviewCount: number) => void;
};

const DEMO_REVIEWS_KEY = "primezora-demo-product-reviews";

export default function ProductReviews({
  slug,
  initialReviews,
  initialRating,
  initialReviewCount,
  onSummaryChange,
}: ProductReviewsProps) {
  const [reviews, setReviews] = useState(initialReviews);
  const [rating, setRating] = useState(0);
  const [content, setContent] = useState("");
  const [hasOwnReview, setHasOwnReview] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [liveBackend, setLiveBackend] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [summary, setSummary] = useState({
    rating: initialRating,
    reviewCount: initialReviewCount,
  });

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const headers: Record<string, string> = {};
        if (
          process.env.NEXT_PUBLIC_SUPABASE_URL &&
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        ) {
          const { data, error: sessionError } =
            await getSupabaseBrowserClient().auth.getSession();
          if (sessionError) throw sessionError;
          if (data.session?.access_token) {
            headers.Authorization = `Bearer ${data.session.access_token}`;
            if (active) setAuthenticated(true);
          }
        }

        try {
          const result = await apiRequest<{
            reviews: ProductReviewView[];
            summary: { rating: number; reviewCount: number };
            hasOwnReview: boolean;
          }>(`/api/products/${encodeURIComponent(slug)}/reviews`, {
            headers,
            cache: "no-store",
          });
          if (active) {
            setLiveBackend(true);
            setReviews(result.reviews);
            setSummary(result.summary);
            setHasOwnReview(result.hasOwnReview);
            onSummaryChange(result.summary.rating, result.summary.reviewCount);
          }
          return;
        } catch (requestError) {
          if (
            !(requestError instanceof ClientApiError) ||
            requestError.code !== "BACKEND_DEMO_MODE"
          ) {
            throw requestError;
          }
        }

        const saved = window.localStorage.getItem(DEMO_REVIEWS_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (parsed && typeof parsed === "object" && slug in parsed) {
            const localReviews = (parsed as Record<string, ProductReviewView[]>)[slug];
            if (Array.isArray(localReviews) && active) {
              setReviews([...localReviews, ...initialReviews].slice(0, 50));
            }
          }
        }
      } catch (loadError) {
        console.error("Could not load saved product reviews:", loadError);
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Reviews could not be loaded."
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [initialReviews, onSummaryChange, slug]);

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSaving(true);

    try {
      if (liveBackend) {
        if (
          !process.env.NEXT_PUBLIC_SUPABASE_URL ||
          !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        ) {
          throw new Error("Customer sign-in is not configured.");
        }
        const { data, error: sessionError } =
          await getSupabaseBrowserClient().auth.getSession();
        if (sessionError) throw sessionError;
        if (!data.session?.access_token) {
          throw new Error("Sign in and complete a purchase to submit a review.");
        }
        const result = await apiRequest<{
          review: ProductReviewView;
          summary: { rating: number; reviewCount: number };
        }>(`/api/products/${encodeURIComponent(slug)}/reviews`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${data.session.access_token}`,
          },
          body: JSON.stringify({ rating, content: content.trim() }),
        });
        setReviews((current) => [
          result.review,
          ...current.filter((item) => item.id !== result.review.id),
        ].slice(0, 50));
        setHasOwnReview(true);
        setSummary(result.summary);
        onSummaryChange(result.summary.rating, result.summary.reviewCount);
        return;
      }

      const review: ProductReviewView = {
        id: `demo-review-${Date.now()}`,
        rating,
        content: content.trim(),
        customerName: "You",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const saved = window.localStorage.getItem(DEMO_REVIEWS_KEY);
      const parsed: unknown = saved ? JSON.parse(saved) : {};
      const bySlug =
        parsed && typeof parsed === "object"
          ? (parsed as Record<string, ProductReviewView[]>)
          : {};
      const productReviews = [review, ...(Array.isArray(bySlug[slug]) ? bySlug[slug] : [])].slice(0, 50);
      window.localStorage.setItem(
        DEMO_REVIEWS_KEY,
        JSON.stringify({ ...bySlug, [slug]: productReviews })
      );
      setReviews((current) => [review, ...current].slice(0, 50));
      setHasOwnReview(true);
      setSummary({
        rating,
        reviewCount: productReviews.length,
      });
      onSummaryChange(rating, productReviews.length);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Unable to save your review."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section
      id="customer-reviews"
      className="border-y border-white/[0.07] bg-[#050707]"
    >
      <div className="container-primezora py-12 sm:py-16">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[8px] uppercase tracking-[0.28em] text-amber-600">
              Customer feedback
            </p>
            <h2 className="mt-3 text-2xl font-bold sm:text-3xl">
              Reviews &amp; Ratings
            </h2>
          </div>
          <div className="flex items-center gap-3" aria-label={`${summary.rating.toFixed(1)} out of 5 stars`}>
            <Star size={22} className="fill-amber-600 text-amber-600" />
            <span className="text-2xl font-bold text-white/90">
              {summary.rating.toFixed(1)}
            </span>
            <span className="text-xs text-white/40">
              ({summary.reviewCount} {summary.reviewCount === 1 ? "review" : "reviews"})
            </span>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
          {isLoading ? (
            <p className="border border-white/[0.08] bg-white/[0.02] p-5 text-xs text-white/40">
              Loading your review status...
            </p>
          ) : hasOwnReview ? (
            <div
              role="status"
              className="border border-emerald-500/20 bg-emerald-500/[0.04] p-5 sm:p-6"
            >
              <h3 className="text-sm font-semibold text-emerald-300">
                Thanks for your review
              </h3>
              <p className="mt-2 text-xs leading-5 text-white/50">
                Your rating and review are shown here and contribute to this
                product&apos;s total rating.
              </p>
            </div>
          ) : (
            <form
              onSubmit={submitReview}
              className="border border-white/[0.08] bg-white/[0.02] p-5 sm:p-6"
            >
            <h3 className="text-sm font-semibold text-white/85">
              {hasOwnReview ? "Update your review" : "Write a review"}
            </h3>
            <p className="mt-2 text-xs leading-5 text-white/45">
              {liveBackend
                ? authenticated
                  ? "Reviews are available to customers with a completed purchase."
                  : "Sign in and complete a purchase to submit a review."
                : "Your review is saved in this browser."}
            </p>
            {liveBackend && !authenticated && (
              <Link href="/login" className="mt-3 inline-block text-xs text-amber-500 hover:text-amber-400">
                Sign in to review
              </Link>
            )}

            <fieldset className="mt-5">
              <legend className="text-xs font-medium text-white/60">
                Your rating
              </legend>
              <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                    onClick={() => setRating(value)}
                    className="rounded p-1 transition hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
                  >
                    <Star
                      size={24}
                      className={
                        value <= rating
                          ? "fill-amber-500 text-amber-500"
                          : "text-white/20"
                      }
                    />
                  </button>
                ))}
              </div>
            </fieldset>

            <label
              htmlFor="product-review-content"
              className="mt-5 block text-xs font-medium text-white/60"
            >
              Your review
            </label>
            <textarea
              id="product-review-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={3_000}
              rows={5}
              required
              placeholder="Share your experience with this product..."
              className="mt-2 w-full resize-y border border-white/10 bg-black/30 px-3 py-2 text-sm leading-6 text-white/85 outline-none placeholder:text-white/25 focus:border-amber-600/60"
            />
            <p className="mt-1 text-right text-[10px] text-white/30">
              {content.length}/3,000
            </p>

            {error && (
              <p role="alert" className="mt-3 text-xs leading-5 text-red-300">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={isSaving || isLoading || rating === 0 || !content.trim()}
              className="mt-5 w-full bg-amber-600 px-4 py-3 text-[10px] font-bold uppercase tracking-[0.15em] text-black transition hover:bg-amber-500 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
            >
              {isSaving
                ? "Publishing..."
                : "Submit review"}
            </button>
            </form>
          )}

          <div>
            <h3 className="text-sm font-semibold text-white/85">
              What customers say
            </h3>
            {isLoading && (
              <p className="mt-5 text-xs text-white/40">Loading reviews...</p>
            )}
            {!isLoading && reviews.length === 0 && (
              <p className="mt-5 border border-white/[0.07] p-5 text-sm text-white/45">
                No written reviews yet. Be the first to share your experience.
              </p>
            )}
            <div className="mt-4 space-y-3">
              {reviews.map((review) => (
                <article
                  key={review.id}
                  className="border border-white/[0.07] bg-white/[0.015] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white/80">
                        {review.customerName}
                      </p>
                      <time
                        dateTime={review.createdAt}
                        className="mt-1 block text-[10px] text-white/35"
                      >
                        {new Date(review.createdAt).toLocaleDateString("en-LK", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </time>
                    </div>
                    <div
                      className="flex gap-0.5"
                      aria-label={`${review.rating} out of 5 stars`}
                    >
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          size={13}
                          className={
                            star <= review.rating
                              ? "fill-amber-500 text-amber-500"
                              : "text-white/15"
                          }
                        />
                      ))}
                    </div>
                  </div>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-white/65">
                    {review.content}
                  </p>
                </article>
              ))}
              {reviews.length >= 50 && (
                <p className="pt-2 text-xs text-white/35">
                  Showing the 50 most recent reviews.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
