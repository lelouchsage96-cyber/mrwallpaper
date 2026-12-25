import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, RotateCcw, Share2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { showActionToast } from "@/components/action-toast";
import { LazyImage } from "@/components/lazy";
import { QuizMark } from "@/components/quiz-mark";
import { SoftLink } from "@/components/soft-link";
import { WallpaperCard as GridCard } from "@/components/wallpaper-card";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { noindexHead } from "@/lib/seo";
import { getQuiz, getQuizCards } from "@/lib/server/quiz";
import type { WallpaperCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { gridImage } from "@/lib/wallpaper-card-media";
import { MAX_QUESTIONS, QuizGame, type PackedQuiz, type QuizOption, type QuizQuestion } from "@/lib/wallpaper-quiz";

export const Route = createFileRoute("/find")({
  validateSearch: (search: Record<string, unknown>): { from?: string } => ({
    from: typeof search.from === "string" && /^[a-z_-]{1,24}$/.test(search.from) ? search.from : undefined,
  }),
  headers: () => publicDocumentHeaders(),
  head: () => noindexHead("Find your wallpaper | MrWallpaper", "/find"),
  component: FindPage,
});

const GUESSES = 3;

type Stage =
  | { name: "intro" }
  | { name: "question"; question: QuizQuestion }
  | { name: "thinking" }
  | { name: "guess"; at: number }
  | { name: "over" }
  | { name: "error" };

/** Kept while the tab is open, so coming back from a wallpaper shows the guess again. */
let kept: { game: QuizGame; cards: WallpaperCard[]; at: number } | null = null;

function FindPage() {
  const router = useRouter();
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>({ name: "intro" });
  const [cards, setCards] = useState<WallpaperCard[]>([]);
  const [tint, setTint] = useState<string | null>(null);
  const game = useRef<QuizGame | null>(null);
  const packed = useRef<Promise<PackedQuiz | null> | null>(null);
  // Bumped on every restart, so a slow answer from an earlier game is ignored.
  const round = useRef(0);

  const load = useCallback(() => {
    packed.current ??= getQuiz().catch(() => null);
    return packed.current;
  }, []);

  useEffect(() => {
    if (kept) {
      game.current = kept.game;
      setCards(kept.cards);
      setStage(kept.at < GUESSES ? { name: "guess", at: kept.at } : { name: "over" });
    }
    // The table arrives while the visitor reads the first screen.
    void load();
  }, [load]);

  async function start() {
    const mine = ++round.current;
    kept = null;
    setCards([]);
    setTint(null);
    setStage({ name: "thinking" });
    const quiz = await load();
    if (mine !== round.current) return;
    if (!quiz?.ids.length) {
      packed.current = null;
      setStage({ name: "error" });
      return;
    }
    game.current = new QuizGame(quiz);
    advance();
  }

  function advance() {
    const question = game.current?.next();
    if (question) setStage({ name: "question", question });
    else void guess();
  }

  async function guess() {
    const current = game.current;
    if (!current) return;
    const mine = round.current;
    setStage({ name: "thinking" });
    try {
      const [found] = await Promise.all([
        getQuizCards({ data: { ids: current.best(GUESSES + 6).map((entry) => entry.id) } }),
        new Promise((resolve) => setTimeout(resolve, 700)),
      ]);
      if (mine !== round.current) return;
      if (!found.length) throw new Error("No cards");
      setCards(found);
      kept = { game: current, cards: found, at: 0 };
      setStage({ name: "guess", at: 0 });
      window.scrollTo(0, 0);
    } catch {
      if (mine === round.current) setStage({ name: "error" });
    }
  }

  function answer(question: QuizQuestion, value: string) {
    game.current?.answer(question, value);
    if (question.kind === "pick") {
      const hex = question.options.find((option) => option.id === value)?.hex;
      if (hex) setTint(hex);
    }
    advance();
  }

  function back() {
    const question = game.current?.undo();
    if (question?.id === "colour") setTint(null);
    if (question) setStage({ name: "question", question });
    else setStage({ name: "intro" });
  }

  function wrong(at: number) {
    const next = at + 1;
    if (kept) kept.at = next;
    setStage(next < Math.min(GUESSES, cards.length) ? { name: "guess", at: next } : { name: "over" });
    window.scrollTo(0, 0);
  }

  function close() {
    const index = (window.history.state as { __TSR_index?: number } | null)?.__TSR_index;
    if (typeof index === "number" && index > 0) router.history.back();
    else void navigate({ to: "/app" });
  }

  const asked = game.current?.asked.length ?? 0;
  const playing = stage.name === "question";
  const done = stage.name === "guess" || stage.name === "over";

  return (
    <main className="mw-quiz mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <header className="flex h-11 items-center gap-3">
        {playing ? (
          <IconButton label="Previous question" onClick={back}><ArrowLeft className="size-5" /></IconButton>
        ) : (
          <IconButton label="Close" onClick={close}><X className="size-5" /></IconButton>
        )}
        <div className="min-w-0 flex-1">
          {playing ? (
            <div
              role="progressbar"
              aria-label="Questions answered"
              aria-valuemin={0}
              aria-valuemax={MAX_QUESTIONS}
              aria-valuenow={asked}
              className="h-1.5 overflow-hidden rounded-full bg-elevated"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-300 ease-out"
                style={{ width: `${Math.max(6, (asked / MAX_QUESTIONS) * 100)}%` }}
              />
            </div>
          ) : null}
        </div>
        {playing ? (
          <IconButton label="Close" onClick={close}><X className="size-5" /></IconButton>
        ) : done ? (
          <IconButton label="Play again" onClick={() => void start()}><RotateCcw className="size-5" /></IconButton>
        ) : <span className="size-10" />}
      </header>

      {stage.name === "intro" ? (
        <section className="mw-quiz-step flex flex-1 flex-col items-center justify-center text-center">
          <Phone tint={null} className="w-32 text-[4rem]" />
          <h1 className="mt-8 text-4xl text-fg">Picture a wallpaper</h1>
          <p className="mt-3 max-w-xs text-base text-muted">
            Answer a few quick questions and I’ll guess the one for you.
          </p>
          <Button className="mt-8 h-13 w-full max-w-xs rounded-full text-base" onClick={() => void start()}>
            Start
          </Button>
        </section>
      ) : null}

      {stage.name === "thinking" ? (
        <section role="status" className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="mw-quiz-thinking"><Phone tint={tint} className="w-32 text-[4rem]" /></div>
          <p className="mt-8 font-display text-2xl text-fg">Let me think…</p>
        </section>
      ) : null}

      {stage.name === "question" ? (
        <section key={stage.question.id} className="mw-quiz-step flex flex-1 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center py-5 text-center">
            <Phone tint={tint} className="w-20 text-[2.75rem] [@media(max-height:740px)]:w-12 [@media(max-height:740px)]:text-[1.75rem] [@media(max-height:560px)]:hidden" />
            <p className="mt-5 text-sm text-muted">Question {asked + 1}</p>
            <h1 aria-live="polite" className="mt-1 text-[2rem] text-fg">{stage.question.text}</h1>
          </div>
          <Answers question={stage.question} onAnswer={(value) => answer(stage.question, value)} />
        </section>
      ) : null}

      {stage.name === "guess" && cards[stage.at] ? (
        <Guess key={cards[stage.at].id} card={cards[stage.at]} at={stage.at} onWrong={() => wrong(stage.at)} />
      ) : null}

      {stage.name === "over" ? (
        <section className="mw-quiz-step pt-6">
          <h1 className="text-center text-3xl text-fg">You got me this time</h1>
          <p className="mt-2 text-center text-sm text-muted">These came closest to your answers.</p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {cards.slice(GUESSES).map((card) => <GridCard key={card.id} wallpaper={card} />)}
          </div>
          <Button className="mt-6 h-12 w-full rounded-full" onClick={() => void start()}>Play again</Button>
        </section>
      ) : null}

      {stage.name === "error" ? (
        <section className="flex flex-1 flex-col items-center justify-center text-center">
          <h1 className="text-3xl text-fg">That didn’t load</h1>
          <p className="mt-2 text-sm text-muted">Check your connection and try again.</p>
          <Button className="mt-6 rounded-full px-8" onClick={() => void start()}>Try again</Button>
          <SoftLink href="/app/explore" className="mt-4 text-sm text-muted underline underline-offset-4">
            Browse wallpapers instead
          </SoftLink>
        </section>
      ) : null}
    </main>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-10 shrink-0 place-items-center rounded-full bg-elevated text-fg transition-transform duration-150 ease-out active:scale-90"
    >
      {children}
    </button>
  );
}

/** A little phone whose screen takes the colour the visitor picks. */
function Phone({ tint, className }: { tint: string | null; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "mw-quiz-phone relative grid aspect-[9/17] place-items-center overflow-hidden rounded-[22%/12%] shadow-[0_18px_50px_-12px_rgb(139_92_246_/_0.6)] ring-2 ring-fg/20",
        className,
      )}
      style={{ backgroundColor: tint ?? "var(--color-brand)" }}
    >
      <span className="absolute inset-0 bg-gradient-to-br from-white/35 via-transparent to-black/45" />
      <span className="absolute top-[4%] h-[3%] w-1/4 rounded-full bg-black/60" />
      <span className="relative font-display leading-none text-white [text-shadow:0_2px_10px_rgb(0_0_0_/_0.55)]">?</span>
    </div>
  );
}

const answerClass =
  "flex min-h-13 items-center justify-center rounded-2xl bg-elevated px-4 py-3 text-center text-base font-medium text-fg ring-1 ring-border transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] active:bg-brand/25";

function Answers({ question, onAnswer }: { question: QuizQuestion; onAnswer: (value: string) => void }) {
  // One tap, one answer: a quick double tap must not also answer the next question.
  const taken = useRef(false);
  function choose(value: string) {
    if (taken.current) return;
    taken.current = true;
    onAnswer(value);
  }
  const none = question.kind === "pick" && question.none;
  const swatches = question.kind === "pick" && question.options.every((option) => option.hex);
  return (
    <div>
      {question.kind === "yesno" ? (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className={answerClass} onClick={() => choose("yes")}>Yes</button>
          <button type="button" className={answerClass} onClick={() => choose("no")}>No</button>
        </div>
      ) : swatches ? (
        <div className="grid grid-cols-6 gap-x-1 gap-y-4">
          {question.options.map((option) => <Swatch key={option.id} option={option} onPick={() => choose(option.id)} />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {question.options.map((option) => (
            <button key={option.id} type="button" className={answerClass} onClick={() => choose(option.id)}>
              {option.label}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => choose(none ? "none" : "unsure")}
        className="mt-3 h-11 w-full rounded-full text-sm text-muted active:text-fg"
      >
        {none ? "None of these" : "Not sure"}
      </button>
    </div>
  );
}

function Swatch({ option, onPick }: { option: QuizOption; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className="group flex flex-col items-center gap-1.5 text-xs text-muted">
      <span
        aria-hidden="true"
        className="size-11 rounded-full ring-1 ring-inset ring-fg/25 transition-transform duration-150 ease-out group-active:scale-90"
        style={{ background: `radial-gradient(circle at 32% 28%, rgb(255 255 255 / 0.45), transparent 55%), ${option.hex}` }}
      />
      {option.label}
    </button>
  );
}

function Guess({ card, at, onWrong }: { card: WallpaperCard; at: number; onWrong: () => void }) {
  const image = gridImage(card, 1080);
  const path = `/wallpaper/${card.slug || card.id}`;

  async function share() {
    const url = `${window.location.origin}${path}`;
    try {
      const native = typeof navigator.share === "function";
      if (native) await navigator.share({ title: card.title, text: "MrWallpaper guessed my wallpaper", url });
      else await navigator.clipboard.writeText(url);
      trackEvent("share", { wallpaperId: card.id, categorySlug: card.categorySlug, metadata: { method: native ? "native" : "clipboard" } });
      showActionToast(native ? "Shared" : "Link copied");
    } catch {
      // Closed the share sheet.
    }
  }

  return (
    <section className="mw-quiz-step flex flex-1 flex-col items-center pt-2 text-center">
      <p className="text-sm text-muted">{at === 0 ? "I’m thinking of…" : at === 1 ? "Then maybe…" : "Last try…"}</p>
      <h1 className="mt-1 line-clamp-2 text-2xl text-fg">{card.title}</h1>
      <SoftLink
        href={path}
        aria-label={`Open ${card.title}`}
        className="mt-4 block w-[min(68vw,calc((100dvh-20.5rem)*9/16))] min-w-40 overflow-hidden rounded-[26px] shadow-[0_24px_60px_-18px_rgb(139_92_246_/_0.7)] ring-2 ring-fg/15"
      >
        <span className="block aspect-[9/16] bg-elevated">
          <LazyImage
            src={image.src}
            srcSet={image.srcSet}
            sizes="68vw"
            fallback={card.thumbnailUrl}
            alt={card.altText}
            width={card.width}
            height={card.height}
            priority
            className="size-full object-cover"
          />
        </span>
      </SoftLink>
      <div className="mt-auto w-full pt-5">
        <div className="flex gap-3">
          <SoftLink
            href={path}
            className="mw-chrome-btn flex h-13 flex-1 items-center justify-center rounded-full text-base font-medium transition-transform duration-150 ease-out active:scale-[0.97]"
          >
            That’s the one
          </SoftLink>
          <button
            type="button"
            aria-label="Share"
            onClick={() => void share()}
            className="grid size-13 shrink-0 place-items-center rounded-full bg-elevated text-fg ring-1 ring-border transition-transform duration-150 ease-out active:scale-90"
          >
            <Share2 className="size-5" />
          </button>
        </div>
        <button type="button" onClick={onWrong} className="mt-2 h-11 w-full rounded-full text-sm text-muted active:text-fg">
          Not this one
        </button>
      </div>
    </section>
  );
}
