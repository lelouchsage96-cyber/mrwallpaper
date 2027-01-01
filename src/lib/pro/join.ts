/**
 * Where someone without Pro is on the way to it, and what helps them next.
 * Words and choices only, so every case can be tested.
 */

/** Starts the trip to Patreon that connects an account. */
export const CONNECT_PATH = "/auth/patreon/start";

export type JoinFacts = {
  /** Their Patreon is connected to this account. */
  connected: boolean;
  pro: boolean;
  status: "active" | "declined" | "cancelled" | "none";
};

export type JoinStep =
  /** Hasn't joined, as far as anyone knows. */
  | "new"
  /** Went to Patreon to join and came back. Connecting is all that is left. */
  | "back"
  /** Connected, but not a member. */
  | "connected"
  /** A member whose payment didn't go through. */
  | "declined"
  /** Was a member. Cancelled and run out, or refunded. */
  | "ended";

export function joinStep(me: JoinFacts | null, wentToJoin: boolean): JoinStep {
  if (!me?.connected) return wentToJoin ? "back" : "new";
  if (me.status === "declined") return "declined";
  return me.status === "cancelled" ? "ended" : "connected";
}

export type JoinOffer = {
  /** The main button. */
  first: "join" | "connect";
  join: string;
  connect: string;
  title: string | null;
  text: string;
};

/** The buttons and the words around them. */
export function joinOffer(step: JoinStep, price: string): JoinOffer {
  const join = `Join for ${price}`;
  const check = "Check again";
  return {
    new: {
      first: "join",
      join,
      connect: "Connect Patreon",
      title: null,
      text: "It renews each month on Patreon until you cancel, and you can cancel any time. Already a member? Connect once and Pro opens.",
    },
    back: {
      first: "connect",
      join,
      connect: "I’ve joined, connect my Patreon",
      title: "One last step",
      text: "Connect the Patreon account you joined with, and Pro opens here. You only do this once.",
    },
    connected: {
      first: "join",
      join,
      connect: check,
      title: null,
      text: "Your Patreon is connected. Once you join there, Pro opens here by itself.",
    },
    declined: {
      first: "join",
      join: "Fix the payment on Patreon",
      connect: check,
      title: "Your last payment didn’t go through",
      text: "Update your card on Patreon and try the payment again there. Pro comes back here by itself.",
    },
    ended: {
      first: "join",
      join: `Join again for ${price}`,
      connect: check,
      title: "Your Pro has ended",
      text: "Everything you saved is still yours. Join again on Patreon and Pro opens here by itself.",
    },
  }[step] as JoinOffer;
}

/** What Patreon's trip ended with, as it stands in the address. */
export const TRIPS = ["ok", "moved", "join", "no", "again", "error"] as const;
export type Trip = (typeof TRIPS)[number];

export const isTrip = (value: unknown): value is Trip => TRIPS.includes(value as Trip);

/**
 * The line for someone just back from Patreon. Anyone can be sent the address,
 * so what it claims is only repeated to the person it is true for.
 */
export function tripLine(trip: Trip | undefined, me: JoinFacts | null): string | null {
  switch (trip) {
    case "ok":
      return me?.pro ? "You’re in. Every Pro wallpaper is open for you." : null;
    case "moved":
      return me?.pro ? "You’re in. This Patreon was connected to another account here, so Pro has moved to this one." : null;
    case "join":
      // The other cases have their own words above the buttons.
      return me && joinStep(me, false) === "connected" && !me.pro ? "Your Patreon is connected. Joining is all that’s left." : null;
    case "no":
      return "Nothing was connected. You can try again whenever you like.";
    case "again":
      return "That took a little too long. Tap Connect Patreon once more.";
    case "error":
      return "Patreon didn’t answer just now. Please try again in a few minutes.";
    default:
      return null;
  }
}

/** How long the site remembers that someone went to Patreon to join. */
export const JOINING_FOR = 60 * 60_000;

export const stillJoining = (wentAt: number, now: number): boolean => wentAt <= now && now - wentAt < JOINING_FOR;

/** When to look again after someone connected comes back from joining. Patreon's message can take a moment. */
export const LOOK_AGAIN = [0, 6_000, 15_000, 30_000];

/** What a member reads about how they have Pro. */
export function memberLine(me: { until: number | null; status: JoinFacts["status"]; gift: boolean; role: "admin" | "moderator" | null; connected: boolean }, day: (at: number) => string): string {
  if (me.until !== null) return `You cancelled, and everything stays open until ${day(me.until)}.`;
  if (me.role) return `Pro comes with being ${me.role === "admin" ? "an admin" : "a moderator"} here.`;
  if (me.gift) return "Your Pro is a gift from MrWallpaper. There is nothing to pay.";
  if (me.status === "declined") return "Your last payment didn’t go through. Update your card on Patreon to keep Pro.";
  return "It renews each month on Patreon until you cancel.";
}
