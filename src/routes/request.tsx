import { createFileRoute } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { InfoPageHeader } from "@/components/info-page-header";
import { SiteFooter } from "@/components/site-footer";
import { brand } from "@/lib/brand";
import { pageHead } from "@/lib/seo";
import { submitWallpaperRequest } from "@/lib/server/wallpaper-requests";
import { cn } from "@/lib/utils";
import { REQUEST_LIMITS, REQUEST_TOPIC_IDEAS, type RequestKind } from "@/lib/wallpaper-requests";

export const Route = createFileRoute("/request")({
  head: () =>
    pageHead({
      title: `Request a Wallpaper | ${brand.name}`,
      description: `Tell ${brand.name} what wallpapers you want next, or send feedback about the site.`,
      path: "/request",
    }),
  validateSearch: (search: Record<string, unknown>): { type?: RequestKind; topic?: string } => ({
    type: search.type === "feedback" ? "feedback" : undefined,
    topic: typeof search.topic === "string" ? search.topic.slice(0, REQUEST_LIMITS.topic) : undefined,
  }),
  component: RequestPage,
});

const field =
  "w-full rounded-2xl border border-border bg-elevated/60 px-4 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-fg/40 sm:text-sm";

function RequestPage() {
  const search = Route.useSearch();
  const [kind, setKind] = useState<RequestKind>(search.type ?? "request");
  const [topic, setTopic] = useState(search.topic ?? "");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const openedAt = useRef(0);

  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const res = await submitWallpaperRequest({
        data: {
          kind,
          topic: kind === "request" ? topic : "",
          message,
          email,
          website,
          elapsedMs: Math.max(0, Date.now() - (openedAt.current || Date.now())),
        },
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setSent(true);
    } catch {
      setError("That didn’t send. Please try again.");
    } finally {
      setSending(false);
    }
  }

  function startAnother() {
    setSent(false);
    setMessage("");
    setTopic("");
    openedAt.current = Date.now();
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-[calc(env(safe-area-inset-top)+1.5rem)] sm:pt-[calc(env(safe-area-inset-top)+2rem)]">
      <InfoPageHeader
        eyebrow="Requests"
        title="Request a wallpaper"
        description="Tell us what you’d like to see next, or how we can make the site better. We read every message."
        backHref="/app/explore"
        backLabel="Explore"
      />

      <section className="mt-8 max-w-2xl rounded-2xl border border-border/70 bg-elevated/45 p-5 sm:p-6">
        {sent ? (
          <div className="py-4 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-full bg-fg text-bg">
              <Check className="size-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-2xl text-fg">Thanks, we got it</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              {kind === "request"
                ? "We’ll look at what people ask for most when we add new wallpapers."
                : "Your feedback helps us decide what to fix and build next."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={startAnother}
                className="inline-flex min-h-11 items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg"
              >
                Send another
              </button>
              <a
                href="/app/explore"
                className="inline-flex min-h-11 items-center rounded-full bg-fg px-5 text-sm font-medium text-bg transition-opacity hover:opacity-90"
              >
                Back to Explore
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={send} noValidate>
            <div className="inline-flex rounded-full bg-elevated p-1" role="group" aria-label="What are you sending?">
              {(
                [
                  ["request", "Request a wallpaper"],
                  ["feedback", "Feedback"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={kind === id}
                  onClick={() => setKind(id)}
                  className={cn(
                    "min-h-10 rounded-full px-4 text-sm font-medium transition-colors",
                    kind === id ? "bg-fg text-bg" : "text-muted hover:text-fg",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {kind === "request" ? (
              <div className="mt-5">
                <label htmlFor="request-topic" className="text-sm font-medium text-fg">
                  What kind of wallpaper?
                </label>
                <input
                  id="request-topic"
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  maxLength={REQUEST_LIMITS.topic}
                  placeholder="e.g. Anime, cars, Bible verses"
                  className={cn(field, "mt-2 h-12")}
                />
                <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Quick picks">
                  {REQUEST_TOPIC_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setTopic(idea)}
                      aria-pressed={topic === idea}
                      className={cn(
                        "inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs transition-colors",
                        topic === idea ? "bg-fg text-bg" : "bg-elevated text-muted hover:text-fg",
                      )}
                    >
                      {topic === idea ? null : <Plus className="size-3" aria-hidden="true" />}
                      {idea}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-5">
              <label htmlFor="request-message" className="text-sm font-medium text-fg">
                {kind === "request" ? "Describe it" : "Your feedback"}
              </label>
              <textarea
                id="request-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                maxLength={REQUEST_LIMITS.message}
                rows={5}
                required
                placeholder={
                  kind === "request"
                    ? "Colours, characters, a quote, lock screen or home screen…"
                    : "What should we fix, change or add?"
                }
                className={cn(field, "mt-2 resize-y py-3")}
              />
              <p className="mt-1 text-right text-xs text-subtle">
                {message.length}/{REQUEST_LIMITS.message}
              </p>
            </div>

            <div className="mt-3">
              <label htmlFor="request-email" className="text-sm font-medium text-fg">
                Email <span className="font-normal text-subtle">(optional, only if you’d like a reply)</span>
              </label>
              <input
                id="request-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={REQUEST_LIMITS.email}
                placeholder="you@example.com"
                className={cn(field, "mt-2 h-12")}
              />
            </div>

            {/* Hidden from people; spam bots fill it in and their message is dropped. */}
            <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
              <label htmlFor="request-website">Website</label>
              <input
                id="request-website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </div>

            {error ? (
              <p className="mt-4 text-sm text-red-400" role="alert">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={sending || message.trim().length < REQUEST_LIMITS.messageMin}
              className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-fg px-6 text-sm font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-40 sm:w-auto"
            >
              {sending ? "Sending…" : kind === "request" ? "Send request" : "Send feedback"}
            </button>
          </form>
        )}
      </section>

      <SiteFooter />
    </main>
  );
}
