import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Flame, RotateCcw, Share2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { showActionToast } from "@/components/action-toast";
import { LazyImage } from "@/components/lazy";
import { SoftLink } from "@/components/soft-link";
import { WallpaperCard as GridCard } from "@/components/wallpaper-card";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { readScore, recordGame, type QuizResult, type QuizScore } from "@/lib/quiz-streak";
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
  | { name: "won" }
  | { name: "lost"; at: number }
  | { name: "error" };

/** Kept while the tab is open, so coming back from a wallpaper shows the same screen again. */
let kept: { game: QuizGame; cards: WallpaperCard[]; at: number; result: QuizResult | null } | null = null;

function FindPage() {
  const router = useRouter();
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>({ name: "intro" });
  const [cards, setCards] = useState<WallpaperCard[]>([]);
  const [tint, setTint] = useState<string | null>(null);
  // Read after the first paint: the page is the same cached copy for everyone.
  const [score, setScore] = useState<QuizScore>({ streak: 0, best: 0 });
  const [result, setResult] = useState<QuizResult | null>(null);
  const game = useRef<QuizGame | null>(null);
  const packed = useRef<Promise<PackedQuiz | null> | null>(null);
  // Bumped on every restart, so a slow answer from an earlier game is ignored.
  const round = useRef(0);

  const load = useCallback(() => {
    packed.current ??= getQuiz().catch(() => null);
    return packed.current;
  }, []);

  useEffect(() => {
    setScore(readScore());
    if (kept) {
      game.current = kept.game;
      setCards(kept.cards);
      setResult(kept.result);
      if (!kept.result) setStage({ name: "guess", at: kept.at });
      else setStage(kept.result.won ? { name: "won" } : { name: "lost", at: kept.at });
    }
    // The table arrives while the visitor reads the first screen.
    void load();
  }, [load]);

  async function start() {
    const mine = ++round.current;
    kept = null;
    setCards([]);
    setTint(null);
    setResult(null);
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
        new Promise((resolve) => setTimeout(resolve, 1100)),
      ]);
      if (mine !== round.current) return;
      if (!found.length) throw new Error("No cards");
      setCards(found);
      kept = { game: current, cards: found, at: 0, result: null };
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

  /** The game ends here, once: the streak grows or starts again. */
  function finish(won: boolean, at: number) {
    if (kept?.result) return;
    const ended = recordGame(won);
    if (kept) kept = { ...kept, at, result: ended };
    setResult(ended);
    setScore(ended);
    setStage(won ? { name: "won" } : { name: "lost", at });
    window.scrollTo(0, 0);
  }

  function wrong(at: number) {
    const next = at + 1;
    if (next >= Math.min(GUESSES, cards.length)) return finish(true, at);
    if (kept) kept.at = next;
    setStage({ name: "guess", at: next });
    window.scrollTo(0, 0);
  }

  function close() {
    const index = (window.history.state as { __TSR_index?: number } | null)?.__TSR_index;
    if (typeof index === "number" && index > 0) router.history.back();
    else void navigate({ to: "/app" });
  }

  const asked = game.current?.asked.length ?? 0;
  const playing = stage.name === "question";
  // Not while guessing: starting over there would dodge a lost game.
  const done = stage.name === "won" || stage.name === "lost";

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
          ) : stage.name === "guess" ? (
            <Tries at={stage.at} />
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
          <h1 className="mt-8 text-4xl text-fg">Can you beat me?</h1>
          <p className="mt-3 max-w-xs text-base text-muted">
            Picture any wallpaper from this site. If I can’t guess it in three tries, you win.
          </p>
          <Button className="mt-8 h-13 w-full max-w-xs rounded-full text-base" onClick={() => void start()}>
            {score.streak > 0 ? "Keep my streak going" : "Start"}
          </Button>
          <div className="mt-5 h-9">{score.best > 0 ? <Streak score={score} /> : null}</div>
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
        <Guess key={cards[stage.at].id} card={cards[stage.at]} at={stage.at} onRight={() => finish(false, stage.at)} onWrong={() => wrong(stage.at)} />
      ) : null}

      {stage.name === "won" && result ? (
        <section className="mw-quiz-step relative pt-4 text-center">
          <Confetti />
          <p className="text-sm text-muted">I’m out of guesses</p>
          <h1 className="mt-1 text-4xl text-fg">You beat me!</h1>
          <StreakCount result={result} />
          <Button className="mt-6 h-13 w-full rounded-full text-base" onClick={() => void start()}>
            Go for {result.streak + 1} in a row
          </Button>
          {cards.length > GUESSES ? (
            <>
              <h2 className="mt-9 text-xl text-fg">Was yours one of these?</h2>
              <div className="mt-4 grid grid-cols-2 gap-3 text-left">
                {cards.slice(GUESSES).map((card) => <GridCard key={card.id} wallpaper={card} />)}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {stage.name === "lost" && result && cards[stage.at] ? (
        <Lost card={cards[stage.at]} at={stage.at} result={result} onAgain={() => void start()} />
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

/** Three dots, one for each try: used, this one, still to come. */
function Tries({ at }: { at: number }) {
  return (
    <div role="img" aria-label={`Guess ${at + 1} of ${GUESSES}`} className="flex items-center justify-center gap-2">
      {Array.from({ length: GUESSES }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-2 rounded-full transition-all duration-300 ease-out",
            i === at ? "w-7 bg-brand" : i < at ? "w-2 bg-fg/25" : "w-2 bg-brand/40",
          )}
        />
      ))}
    </div>
  );
}

function Streak({ score }: { score: QuizScore }) {
  return (
    <p className="mw-quiz-step inline-flex h-9 items-center gap-2 rounded-full bg-elevated px-4 text-sm text-fg ring-1 ring-border">
      <Flame aria-hidden="true" className={cn("size-4", score.streak > 0 ? "fill-orange-400 text-orange-400" : "text-muted")} />
      {score.streak > 0 ? `${score.streak} in a row` : "No streak yet"}
      <span className="text-muted">Best {score.best}</span>
    </p>
  );
}

/** After a win: the new streak, and what is left to reach the best one. */
function StreakCount({ result }: { result: QuizResult }) {
  const left = result.best - result.streak;
  return (
    <div className="mw-quiz-pop mt-6 flex flex-col items-center">
      <div className="flex items-center gap-2 font-display text-7xl leading-none text-fg">
        <Flame aria-hidden="true" className="size-14 fill-orange-400 text-orange-400" strokeWidth={1.5} />
        {result.streak}
      </div>
      <p className="mt-3 text-base text-fg">{result.streak === 1 ? "Your streak starts here" : "wins in a row"}</p>
      <p className="mt-1 text-sm text-muted">
        {result.record
          ? "That’s your new best"
          : left > 0
            ? `${left + 1} more to beat your best of ${result.best}`
            : result.streak > 1
              ? "Level with your best. One more beats it"
              : "Win again to make it grow"}
      </p>
    </div>
  );
}

const CONFETTI = ["#8b5cf6", "#f9a8d4", "#fcd34d", "#67e8f9", "#c4b5fd"];

function Confetti() {
  return (
    <div aria-hidden="true" className="mw-quiz-confetti pointer-events-none absolute inset-x-0 top-0 h-0">
      {Array.from({ length: 18 }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37 + 6) % 100}%`,
            backgroundColor: CONFETTI[i % CONFETTI.length],
            animationDelay: `${(i * 53) % 420}ms`,
          }}
        />
      ))}
    </div>
  );
}

function wallpaperPath(card: WallpaperCard) {
  return `/wallpaper/${card.slug || card.id}`;
}

function Picture({ card, className }: { card: WallpaperCard; className?: string }) {
  const image = gridImage(card, 1080);
  return (
    <SoftLink
      href={wallpaperPath(card)}
      aria-label={`Open ${card.title}`}
      className={cn(
        "mw-quiz-reveal mt-4 block w-[min(68vw,calc((100dvh-20.5rem)*9/16))] min-w-40 overflow-hidden rounded-[26px] shadow-[0_24px_60px_-18px_rgb(139_92_246_/_0.7)] ring-2 ring-fg/15",
        className,
      )}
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
  );
}

function Guess({ card, at, onRight, onWrong }: { card: WallpaperCard; at: number; onRight: () => void; onWrong: () => void }) {
  return (
    <section className="mw-quiz-step flex flex-1 flex-col items-center pt-2 text-center">
      <p className="text-sm text-muted">{at === 0 ? "I say it’s…" : at === 1 ? "Hmm. Then it’s…" : "My last try…"}</p>
      <h1 className="mt-1 line-clamp-2 text-2xl text-fg">{card.title}</h1>
      <Picture card={card} />
      <div className="mt-auto grid w-full grid-cols-2 gap-3 pt-5">
        <button type="button" onClick={onWrong} className={cn(answerClass, "min-h-13 rounded-full")}>Nope</button>
        <button
          type="button"
          onClick={onRight}
          className="mw-chrome-btn flex min-h-13 items-center justify-center rounded-full text-base font-medium transition-transform duration-150 ease-out active:scale-[0.97]"
        >
          You got it
        </button>
      </div>
    </section>
  );
}

function Lost({ card, at, result, onAgain }: { card: WallpaperCard; at: number; result: QuizResult; onAgain: () => void }) {
  const path = wallpaperPath(card);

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
      <p className="text-sm text-muted">
        {result.before > 0
          ? `Your streak of ${result.before} ends here. Best ${result.best}`
          : at === 0 ? "First try" : at === 1 ? "On my second try" : "On my very last try"}
      </p>
      <h1 className="mt-1 text-3xl text-fg">I win this one</h1>
      <Picture card={card} />
      <div className="mt-auto w-full pt-5">
        <div className="flex gap-3">
          <SoftLink
            href={path}
            className="mw-chrome-btn flex h-13 flex-1 items-center justify-center rounded-full text-base font-medium transition-transform duration-150 ease-out active:scale-[0.97]"
          >
            Get this wallpaper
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
        <button type="button" onClick={onAgain} className={cn(answerClass, "mt-3 w-full rounded-full")}>
          Rematch
        </button>
      </div>
    </section>
  );
}
