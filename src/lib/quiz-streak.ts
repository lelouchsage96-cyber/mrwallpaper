/**
 * The guessing game's score, kept in this browser only: how many games in a row
 * the visitor has won (the quiz could not guess in three tries), and their best.
 */
export type QuizScore = { streak: number; best: number };

/** One finished game. `before` is the streak a loss has just ended. */
export type QuizResult = QuizScore & { won: boolean; before: number; record: boolean };

const KEY = "mrwallpaper.quiz.score.v1";
const NONE: QuizScore = { streak: 0, best: 0 };

const count = (value: unknown): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;

export function parseScore(raw: string | null): QuizScore {
  try {
    const saved = JSON.parse(raw ?? "null") as Partial<QuizScore> | null;
    const streak = count(saved?.streak);
    return { streak, best: Math.max(streak, count(saved?.best)) };
  } catch {
    return NONE;
  }
}

export function scoreGame(score: QuizScore, won: boolean): QuizResult {
  const streak = won ? score.streak + 1 : 0;
  return {
    won,
    streak,
    best: Math.max(score.best, streak),
    before: score.streak,
    // The first win ever is not a record worth shouting about.
    record: streak > score.best && score.best > 0,
  };
}

/** Used when the browser keeps nothing, so a streak still lasts for the visit. */
let memory: QuizScore = NONE;

export function readScore(): QuizScore {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw === null ? memory : parseScore(raw);
  } catch {
    return memory;
  }
}

export function recordGame(won: boolean): QuizResult {
  const result = scoreGame(readScore(), won);
  memory = { streak: result.streak, best: result.best };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // The game works without storage.
  }
  return result;
}
