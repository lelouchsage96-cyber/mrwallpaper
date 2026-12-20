import { ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SoftLink } from "@/components/soft-link";
import { cardSource, fallBackToThumbnail } from "@/lib/wallpaper-card-media";
import { trackEvent } from "@/lib/analytics";
import { bannerPath, pfpPath } from "@/lib/seo";
import { matchShopProducts, shopProductUrl } from "@/lib/shop-products";
import type { WallpaperCard, WallpaperDetail } from "@/lib/types";

/**
 * Matching profile pictures, TikTok banners and a phone case for one
 * wallpaper. Each column appears only when something genuinely matches, and
 * the whole section is left out when nothing does.
 */
export function CompleteTheLook({
  wallpaper,
  pfps,
  banners,
}: {
  wallpaper: WallpaperDetail;
  pfps: WallpaperCard[];
  banners: WallpaperCard[];
}) {
  const cases = matchShopProducts(wallpaper, 1);
  const columns = [pfps.length > 0, banners.length > 0, cases.length > 0].filter(Boolean).length;
  if (columns === 0) return null;

  return (
    <section className="mt-6 px-4 lg:mt-14 lg:px-6" aria-labelledby="look-title">
      <div className="mb-4 border-t border-border pt-6 lg:pt-8">
        <h2 id="look-title" className="font-display text-xl text-fg lg:text-2xl">Complete the look</h2>
        <p className="mt-0.5 text-xs text-subtle">Match your profile and your phone to this wallpaper</p>
      </div>

      <div className={columns > 1 ? "grid gap-3 md:grid-cols-2 lg:grid-cols-3" : "grid max-w-md gap-3"}>
        {pfps.length > 0 ? (
          <LookPanel label="Profile picture">
            <ul className="flex flex-wrap gap-3">
              {pfps.map((card) => (
                <li key={card.id}>
                  <SoftLink
                    href={pfpPath(card.slug || card.id)}
                    className="block size-16 overflow-hidden rounded-full bg-surface ring-1 ring-border transition-transform hover:scale-105 sm:size-[4.5rem]"
                    title={card.title}
                  >
                    <img src={cardSource(card)} onError={(event) => fallBackToThumbnail(event.currentTarget, card.thumbnailUrl)} alt={card.altText || card.title} loading="lazy" decoding="async" className="size-full object-cover" />
                  </SoftLink>
                </li>
              ))}
            </ul>
          </LookPanel>
        ) : null}

        {banners.length > 0 ? (
          <LookPanel label="TikTok banner">
            <ul className="grid gap-2">
              {banners.map((card) => (
                <li key={card.id}>
                  <SoftLink
                    href={bannerPath(card.slug || card.id)}
                    className="block overflow-hidden rounded-xl bg-surface ring-1 ring-border transition-opacity hover:opacity-90"
                    style={{ aspectRatio: card.width > 0 && card.height > 0 ? `${card.width} / ${card.height}` : "3 / 1" }}
                    title={card.title}
                  >
                    <img src={cardSource(card)} onError={(event) => fallBackToThumbnail(event.currentTarget, card.thumbnailUrl)} alt={card.altText || card.title} loading="lazy" decoding="async" className="size-full object-cover" />
                  </SoftLink>
                </li>
              ))}
            </ul>
          </LookPanel>
        ) : null}

        {cases.map((product) => (
          <LookPanel key={product.slug} label="Phone case">
            <a
              href={shopProductUrl(product)}
              target="_blank"
              rel="noreferrer"
              className="group flex items-center gap-4"
              onClick={() => trackEvent("shop_click", { source: "complete_the_look", wallpaperId: wallpaper.id })}
            >
              <span className="block size-24 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-border">
                <NearImage src={product.image} alt={`${product.name} ${product.style} iPhone case`} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-fg">{product.name}</span>
                <span className="mt-0.5 block text-xs text-muted">
                  {product.style} iPhone case · ${product.price.toFixed(2)}
                </span>
                <span className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-full bg-fg px-3.5 text-xs font-semibold text-bg transition-transform group-hover:-translate-y-0.5">
                  Shop the case
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </span>
              </span>
            </a>
          </LookPanel>
        ))}
      </div>
    </section>
  );
}

function LookPanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-elevated p-4 shadow-[var(--shadow-border)]">
      <p className="mb-3 text-xs font-medium tracking-wide text-subtle uppercase">{label}</p>
      {children}
    </div>
  );
}

/**
 * The shop's case pictures are large files on Fourthwall's servers that we
 * cannot resize, so the picture is only fetched once the visitor scrolls
 * close to it, and never as part of the first page load.
 */
function NearImage({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setNear(true);
        }
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return (
    <span ref={ref} className="block size-full">
      {near ? <img src={src} alt={alt} decoding="async" className="size-full object-contain" /> : null}
    </span>
  );
}
