/** Shared rules for the public "Request a wallpaper" form. */

export const REQUEST_LIMITS = {
  topic: 60,
  messageMin: 4,
  message: 600,
  email: 120,
  /** Sends allowed from one visitor in an hour. */
  perSenderPerHour: 5,
  /** Sends allowed from everyone in a day, so a flood can't fill the table. */
  perDay: 400,
  /** A real person takes at least this long to fill the form. */
  minFillMs: 2500,
} as const;

export type RequestKind = "request" | "feedback";

/** One-tap ideas for what kind of wallpaper someone wants. */
export const REQUEST_TOPIC_IDEAS = [
  "Anime",
  "Bible verses",
  "Quotes",
  "Football",
  "Cars",
  "Dark / AMOLED",
  "Aesthetic",
  "Nature",
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Tidies what the form sent. Returns an error message, or the cleaned values. */
export function cleanRequest(input: {
  kind: RequestKind;
  topic?: string;
  message: string;
  email?: string;
}): { ok: true; topic: string; message: string; email: string } | { ok: false; message: string } {
  const topic = (input.topic ?? "").replace(/\s+/g, " ").trim().slice(0, REQUEST_LIMITS.topic);
  const message = input.message.replace(/\r\n/g, "\n").trim();
  const email = (input.email ?? "").trim().toLowerCase();

  if (message.length < REQUEST_LIMITS.messageMin) {
    return { ok: false, message: input.kind === "request" ? "Tell us a little about the wallpaper you want." : "Write a few words first." };
  }
  if (message.length > REQUEST_LIMITS.message) {
    return { ok: false, message: `Keep it under ${REQUEST_LIMITS.message} characters.` };
  }
  if (email && (email.length > REQUEST_LIMITS.email || !EMAIL_RE.test(email))) {
    return { ok: false, message: "That email doesn’t look right. You can leave it empty." };
  }
  // Links are the usual sign of spam, and a request never needs more than one.
  const links = message.match(/https?:\/\/|www\./gi)?.length ?? 0;
  if (links > 1) return { ok: false, message: "Please leave out links." };

  return { ok: true, topic, message, email };
}
