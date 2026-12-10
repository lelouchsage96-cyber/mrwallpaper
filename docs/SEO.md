# SEO and Search Console

How Mr Wallpaper is meant to appear in search, and how to check it. Figures marked
"as of 2026-12-01" come from the production database on that day. They are not search
data: nothing here claims anything about indexing or ranking.

## What should be indexed

| Page type | URL pattern | Rule |
|---|---|---|
| Home | `/` | Indexed |
| Catalogue | `/wallpapers`, `/wallpapers?page=n` | Indexed; `?q=` searches are `noindex` |
| Category | `/wallpapers/<slug>` | Indexed when it has 8 or more wallpapers, otherwise `noindex, follow` |
| Device hub | `/wallpapers/iphone`, `android`, `ipad`, `tablet` | Indexed (`/wallpapers/all` is not in the sitemap: it duplicates `/wallpapers`) |
| Wallpaper | `/wallpaper/<slug>` | Indexed unless its `robots` column is `noindex` |
| PFP catalogue | `/pfps` | Indexed on default sort; other sorts and searches are `noindex` |
| PFP category | `/pfps/<slug>` | Indexed when it has 8 or more PFPs, otherwise `noindex, follow` |
| PFP | `/pfp/<slug>` | Indexed |
| TikTok banners | `/banners`, `/banners?page=n` | Indexed once there are 8 or more banners, otherwise `noindex`; `?q=` and `?sort=` are `noindex` |
| Banner theme | `/banners/<slug>` | Indexed when it has 8 or more banners, otherwise `noindex, follow` |
| Banner | `/banner/<slug>` | Indexed unless its `robots` column is `noindex`; listed in the sitemap only once `/banners` is indexable |
| Info | `/about`, `/contact`, `/faq`, `/legal/*` | Indexed |

The 8-item threshold lives in `src/lib/seo-discovery.ts` (`MIN_INDEXABLE_CATEGORY_SIZE`).
It is computed from live data, so a thin category becomes indexable again by itself once
it grows. As of 2026-12-01 the thin ones are Islamic (4) and City (6) among wallpaper
categories, and Bible Verse, Vintage, Minimal, Love, Space and Nature among PFP categories.

## Target searches

`/pfps` and its categories target "PFP" and "profile picture" searches for any platform.
They name TikTok, Instagram and Discord as examples, never TikTok alone: PFPs are not a
TikTok-only product. `/banners` and its themes target "TikTok banner". Single PFP and
banner pages keep their own titles. `/banners` carries a short how-to section, and the FAQ
answers both questions, so "how to add a TikTok banner" queries have text to match.

## What must not be indexed

`/app` and everything under it (a client-rendered PWA shell), `/login`, `/onboarding`,
`/reset-password`, `/submit`, `/settings`, `/ops`, `/studio`, `/api/*`, `/_serverFn/*`,
and any search or filter URL (`?q=`, `?sort=`, `?category=`, `?device=`, `?access=`).
These carry `noindex`, are disallowed in `robots.txt`, or both.

Tags deliberately have **no** landing pages. There are about 10,000 tags and roughly 100
are used on 8 or more wallpapers, so tag pages would mostly be thin. Tag chips link to
search, which is `noindex`.

## Expected sitemap size

About 1,140 URLs as of 2026-12-01: 14 fixed pages, 14 wallpaper categories, 5 PFP
categories, about 1,028 wallpapers and 80 PFPs. Each wallpaper and PFP entry carries
an `<image:image>` pointing at the same full-size preview the page uses for `og:image`.
The sitemap is cached for an hour at the edge, so changes take up to an hour to show.

## Search Console checklist

1. **Verify the property.** Prefer a Domain property verified by DNS TXT record: it
   covers `www` and `http` variants and needs no code. To use the HTML-tag method
   instead, put the token in `gscVerification` in `src/routes/__root.tsx` (it is
   empty today) and deploy.
2. **Submit the sitemap.** Sitemaps → add `https://mrwallpaper.org/sitemap.xml`.
   Check that "Discovered URLs" lands near the expected size above.
3. **Spot-check with URL Inspection** after each SEO deploy: one wallpaper, one
   category, `/wallpapers/iphone`, one thin category (should report "Excluded by
   'noindex' tag"), and `/app` (should report "Blocked by robots.txt").
4. **Pages report.** Expect "Excluded by 'noindex' tag" for thin categories and
   search URLs, and "Blocked by robots.txt" for `/app` and query URLs. Both are
   intended. Investigate "Duplicate without user-selected canonical" or
   "Soft 404" if they appear for wallpaper pages.
5. **Performance report.** Compare 28-day windows, not days. Filter by page
   (`/wallpaper/`, `/wallpapers/`) to see templates separately, and by search
   appearance to separate Google Images from web results.
6. **Core Web Vitals report.** Needs real Chrome traffic before it shows data.
   Check the mobile tab first.

## Data checks worth repeating

- Duplicate titles: as of 2026-12-01, "The World Is Yours" and "Be Kind to Your
  Mind Quote" each exist twice with identical SEO titles. Rename one of each in Ops.
- Every approved wallpaper had an SEO title and alt text as of 2026-12-01; three had
  no description (a description is generated for them).
