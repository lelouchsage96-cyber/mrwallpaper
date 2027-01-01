import { Instagram } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { brand } from "@/lib/brand";

function XIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M18.244 2H21.5l-7.12 8.136L22.75 22h-6.555l-5.134-6.714L5.188 22H1.93l7.61-8.697L1.5 2h6.72l4.64 6.135L18.244 2Zm-1.143 17.91h1.804L7.24 3.98H5.304L17.1 19.91Z" />
    </svg>
  );
}

function TikTokIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M14.5 2h3.15c.2 1.65 1.16 3.2 2.73 4.16.84.52 1.73.77 2.62.83v3.19a8.3 8.3 0 0 1-5.27-1.65v7.2A6.27 6.27 0 1 1 12.3 9.5v3.24a3.08 3.08 0 1 0 2.2 2.95V2Z" />
    </svg>
  );
}

function PinterestIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 2a10 10 0 0 0-3.64 19.31c-.08-1.58-.02-3.48.4-5.28l1.29-5.46s-.32-.65-.32-1.61c0-1.51.87-2.64 1.96-2.64.93 0 1.37.7 1.37 1.53 0 .94-.59 2.33-.9 3.62-.26 1.08.54 1.96 1.6 1.96 1.93 0 3.41-2.03 3.41-4.97 0-2.6-1.87-4.42-4.54-4.42-3.1 0-4.91 2.32-4.91 4.72 0 .94.36 1.94.81 2.49.09.11.1.2.08.31l-.3 1.21c-.05.2-.16.24-.36.15-1.35-.63-2.2-2.61-2.2-4.2 0-3.42 2.49-6.56 7.17-6.56 3.77 0 6.69 2.69 6.69 6.28 0 3.75-2.36 6.77-5.64 6.77-1.1 0-2.14-.57-2.49-1.25l-.68 2.58c-.25.95-.92 2.14-1.37 2.87.99.3 2.04.47 3.13.47A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

const socialClass =
  "grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-fg";

// 44px-tall rows so links are easy to hit with a thumb (were ~20px).
const footerLinkClass = "inline-flex min-h-11 items-center transition-colors hover:text-fg";

export function SiteFooter({ faqHref = "/faq" }: { faqHref?: string }) {
  return (
    <footer className="mt-16 border-t border-border pt-7 text-sm text-muted">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <p className="shrink-0 pt-0.5 text-sm text-muted">
          © {new Date().getUTCFullYear()}{" "}
          <a href="/" className="transition-colors hover:text-fg">{brand.name}</a>. All Rights Reserved.
        </p>

        <nav
          aria-label="Footer"
          className="flex flex-1 flex-col gap-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-0 lg:justify-center"
        >
          <span className="flex flex-wrap gap-x-5 gap-y-0 sm:pr-4">
            <a href="/about" className={footerLinkClass}>About {brand.spacedName}</a>
            <a href="/contact" className={footerLinkClass}>Contact</a>
            <a href={faqHref} className={footerLinkClass}>FAQ</a>
            <a href="/pfps" className={footerLinkClass}>PFPs</a>
            <a href="/banners" className={footerLinkClass}>TikTok banners</a>
            <a href="/browse" className={footerLinkClass}>Browse A to Z</a>
            <a href="/create?from=footer" className={footerLinkClass}>Make your own</a>
            <a href="/request" className={footerLinkClass}>Request a wallpaper</a>
          </span>

          <span className="flex flex-wrap gap-x-5 gap-y-0 sm:border-l sm:border-border sm:px-4">
            <a href={brand.legal.privacy} className={footerLinkClass}>Privacy</a>
            <a href={brand.legal.terms} className={footerLinkClass}>Terms</a>
            <a href={brand.legal.copyright} className={footerLinkClass}>Copyright</a>
            <a href={brand.legal.guidelines} className={footerLinkClass}>Guidelines</a>
          </span>

          <span className="flex flex-wrap gap-x-5 gap-y-0 sm:border-l sm:border-border sm:pl-4">
            {/* Gone while Pro is closed, and without "Get" for someone who has it. See styles.css. */}
            <a href="/pro" className="mw-pro-link inline-flex min-h-11 items-center font-medium text-fg/90 transition-colors hover:text-fg">
              <span className="mw-pro-get">Get&nbsp;</span>MrWallpaper Pro
            </a>
            <a
              href={brand.shop.fourthwall}
              target="_blank"
              rel="noreferrer"
              aria-label="Shop Cases & Merch on Fourthwall (opens in a new tab)"
              onClick={() => trackEvent("shop_click", { source: "footer_fourthwall" })}
              className="inline-flex min-h-11 items-center font-medium text-fg/90 transition-colors hover:text-fg"
            >
              Shop Cases & Merch ↗
            </a>
          </span>
        </nav>

        <div className="flex shrink-0 items-center gap-1" aria-label="Social links">
          <a href={brand.social.x} target="_blank" rel="noreferrer" aria-label="X" className={socialClass}>
            <XIcon />
          </a>
          <a href={brand.social.tiktok} target="_blank" rel="noreferrer" aria-label="TikTok" className={socialClass}>
            <TikTokIcon />
          </a>
          <a href={brand.social.instagram} target="_blank" rel="noreferrer" aria-label="Instagram" className={socialClass}>
            <Instagram className="size-5" />
          </a>
          <a href={brand.social.pinterest} target="_blank" rel="noreferrer" aria-label="Pinterest" className={socialClass}>
            <PinterestIcon />
          </a>
        </div>
      </div>
    </footer>
  );
}
