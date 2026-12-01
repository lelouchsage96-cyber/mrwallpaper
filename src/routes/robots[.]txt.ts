import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL } from "@/lib/seo";

const BODY = `User-agent: *
Allow: /
Disallow: /ops
Disallow: /ops/
Disallow: /studio
Disallow: /studio/
Disallow: /login
Disallow: /onboarding
Disallow: /api/
Disallow: /auth/
Disallow: /_serverFn/
Disallow: /app
Disallow: /app/
Disallow: /settings
Disallow: /favorites
Disallow: /downloads
Disallow: /notifications
Disallow: /submit

# Filter and search URLs are unbounded, noindex and uncacheable, and a crawler
# walking them reaches the database on every request. Paginated catalogue URLs
# (?page=n) stay crawlable: they are canonical and cached.
Disallow: /*?q=
Disallow: /*&q=
Disallow: /*?sort=
Disallow: /*&sort=
Disallow: /*?category=
Disallow: /*&category=
Disallow: /*?device=
Disallow: /*&device=
Disallow: /*?access=
Disallow: /*&access=

Sitemap: ${SITE_URL}/sitemap.xml
`;

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: async () =>
        new Response(BODY, {
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "public, max-age=86400",
          },
        }),
    },
  },
});
