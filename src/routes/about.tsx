import { createFileRoute } from "@tanstack/react-router";
import { InfoPageHeader } from "@/components/info-page-header";
import { LinkedText } from "@/components/linked-text";
import { SiteFooter } from "@/components/site-footer";
import { brand } from "@/lib/brand";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/about")({
  head: () =>
    pageHead({
      title: `About ${brand.spacedName} | ${brand.name}`,
      description: `${brand.spacedName} (mrwallpaper.org) has free wallpapers, PFPs and TikTok banners, a maker for your own designs and a wallpaper quiz. See what is here and how it works.`,
      path: "/about",
    }),
  component: AboutPage,
});

/** What visitors can use today. Private tools stay out of this list. */
const OFFERS = [
  {
    href: "/wallpapers",
    title: "Wallpapers",
    text: "HD and 4K designs for iPhone, Android, iPad and other tablets: Bible verses, motivational quotes, anime, AMOLED, nature, minimal and more.",
  },
  {
    href: "/pfps",
    title: "PFPs",
    text: "Square profile pictures that fit TikTok, Instagram, Discord, X, WhatsApp and other apps.",
  },
  {
    href: "/banners",
    title: "TikTok banners",
    text: "Use the full banner as your profile background, or download it as three tiles to post and pin.",
  },
  {
    href: "/create?from=about",
    title: "Make your own",
    text: "Turn a Bible verse, a quote, your name or your own photo into a wallpaper, PFP or banner. No account needed.",
  },
  {
    href: "/find?from=about",
    title: "Can you beat me?",
    text: "Picture a wallpaper from the site and answer a few questions. If we can’t guess it in three tries, you win.",
  },
  {
    href: "/request",
    title: "Request a wallpaper",
    text: "Tell us what you’d like to see next, or what we could do better.",
  },
] as const;

const NOTES = [
  {
    title: "Free to use",
    text: "Everything in the main gallery is free. [MrWallpaper Pro](/pro) is an optional membership with extra packs, new wallpapers a few days early and no daily limit. Without an account, you can download 3 items a day. A free account gets 10 a day and lets you save things to boards and see your past downloads.",
  },
  {
    title: "Matches that go together",
    text: "Many wallpapers come with a “Complete the look” section, where we suggest PFPs and banners in a similar style.",
  },
  {
    title: "Made with your help",
    text: "You can [submit a wallpaper](/submit) you created. We look at every one by hand before it goes up, and our [Community Guidelines](/legal/guidelines) say what fits.",
  },
  {
    title: "Fair to artists",
    text: "If something here uses your work without permission, our [Copyright Policy](/legal/copyright) shows how to tell us.",
  },
] as const;

function AboutPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-[calc(env(safe-area-inset-top)+1.5rem)] sm:pt-[calc(env(safe-area-inset-top)+2rem)]">
      <InfoPageHeader
        eyebrow="About"
        title={`About ${brand.spacedName}`}
        description="Free wallpapers, PFPs and TikTok banners, plus a tool to make your own."
      />

      <p className="mt-8 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
        {brand.spacedName}, written {brand.name} in our logo and web address, is a free website for making your phone and your profiles look like you. Pick something ready-made, or make your own.
      </p>

      <h2 className="mt-10 font-display text-2xl text-fg sm:text-3xl">What you’ll find here</h2>
      <ul className="mt-4 grid max-w-3xl gap-3 sm:grid-cols-2">
        {OFFERS.map((offer) => (
          <li key={offer.href}>
            <a
              href={offer.href}
              className="block h-full rounded-2xl border border-border/70 bg-elevated/45 p-5 transition-colors hover:bg-surface/80"
            >
              <span className="block text-base font-medium text-fg">{offer.title}</span>
              <span className="mt-1.5 block text-sm leading-relaxed text-muted">{offer.text}</span>
            </a>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 font-display text-2xl text-fg sm:text-3xl">How it works</h2>
      <dl className="mt-4 max-w-2xl space-y-5 text-sm leading-relaxed text-muted sm:text-base">
        {NOTES.map((note) => (
          <div key={note.title}>
            <dt className="font-medium text-fg">{note.title}</dt>
            <dd className="mt-1"><LinkedText>{note.text}</LinkedText></dd>
          </div>
        ))}
      </dl>

      <p className="mt-10 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
        Like what we do? You can leave a tip on{" "}
        <a href={brand.support.kofi} target="_blank" rel="noreferrer" className="font-medium text-fg underline underline-offset-4">Ko-fi</a>{" "}
        or look at the phone cases and merch in{" "}
        <a href={brand.shop.fourthwall} target="_blank" rel="noreferrer" className="font-medium text-fg underline underline-offset-4">our shop</a>
        . Questions are welcome on our{" "}
        <a href="/contact" className="font-medium text-fg underline underline-offset-4">Contact page</a>.
      </p>

      <SiteFooter />
    </main>
  );
}
