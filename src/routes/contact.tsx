import { createFileRoute } from "@tanstack/react-router";
import { InfoPageHeader } from "@/components/info-page-header";
import { SiteFooter } from "@/components/site-footer";
import { brand } from "@/lib/brand";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/contact")({
  head: () =>
    pageHead({
      title: `Contact | ${brand.name}`,
      description: `Contact ${brand.name} for support, feedback, or copyright questions.`,
      path: "/contact",
    }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-[calc(env(safe-area-inset-top)+1.5rem)] sm:pt-[calc(env(safe-area-inset-top)+2rem)]">
      <InfoPageHeader
        eyebrow="Contact"
        title="Contact Us"
        description="Questions, feedback or a problem with a wallpaper? Message us on Instagram, or write to us here on the site."
      />

      <section className="mt-8 max-w-2xl rounded-2xl border border-border/70 bg-elevated/45 p-5 sm:p-6">
        <p className="text-sm leading-relaxed text-muted sm:text-base">
          Please include the address of the wallpaper or page you mean, so we can help faster. To write to us here, choose Feedback on the form and add your email if you’d like a reply.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <a
            href={brand.social.instagram}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center rounded-full bg-fg px-5 text-sm font-medium text-bg transition-opacity hover:opacity-90"
          >
            Message us on Instagram
          </a>
          <a
            href="/request"
            className="inline-flex min-h-11 items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg transition-colors hover:bg-surface"
          >
            Write to us here
          </a>
        </div>

        <p className="mt-6 border-t border-border/70 pt-5 text-sm text-muted">
          If something here uses your work without permission, see our{" "}
          <a href={brand.legal.copyright} className="font-medium text-fg underline underline-offset-4">
            Copyright Policy
          </a>
          .
        </p>
      </section>

      <SiteFooter />
    </main>
  );
}
