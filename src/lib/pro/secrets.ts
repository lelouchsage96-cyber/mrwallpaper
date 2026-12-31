import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Signed links, signed sign-in steps and the locked box for Patreon's keys.
 * Server only. Every use has a key of its own, made from the site's secret.
 */

const keyFor = (secret: string, use: string): Buffer => {
  if (secret.length < 16) throw new Error("pro: the site's secret is missing");
  return createHmac("sha256", secret).update(`mrwallpaper-pro:${use}`).digest();
};

export function same(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const sign = (secret: string, use: string, text: string): string =>
  createHmac("sha256", keyFor(secret, use)).update(text).digest("base64url");

/** A link to one file that stops working at `expires`. */
export function signFile(secret: string, file: string, expires: number): string {
  return `e=${expires}&s=${sign(secret, "file", `${file}|${expires}`)}`;
}

export function fileSignatureOk(secret: string, file: string, query: URLSearchParams, now: number): boolean {
  const expires = Number(query.get("e"));
  if (!Number.isSafeInteger(expires) || expires < now) return false;
  return same(query.get("s") ?? "", sign(secret, "file", `${file}|${expires}`));
}

export type ConnectStep = { userId: string; as: "member" | "owner"; nonce: string; expires: number };

/** Sent to Patreon and back, so the answer can only finish the visit that asked. */
export function packStep(secret: string, step: ConnectStep): string {
  const body = Buffer.from(JSON.stringify(step)).toString("base64url");
  return `${body}.${sign(secret, "connect", body)}`;
}

export function openStep(secret: string, packed: string, nonce: string, now: number): ConnectStep | null {
  const [body = "", signature = ""] = packed.split(".");
  if (!nonce || !same(signature, sign(secret, "connect", body))) return null;
  try {
    const step = JSON.parse(Buffer.from(body, "base64url").toString()) as ConnectStep;
    return step.expires >= now && same(step.nonce, nonce) ? step : null;
  } catch {
    return null;
  }
}

/** Patreon signs each message with HMAC-MD5 of the exact bytes it sent. */
export function webhookSignatureOk(secret: string, body: Uint8Array, signature: string): boolean {
  if (!secret || !/^[0-9a-f]{32}$/i.test(signature)) return false;
  return same(createHmac("md5", secret).update(body).digest("hex"), signature.toLowerCase());
}

/** Locks a value so the stored file is useless without the site's secret. */
export function seal(secret: string, value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(secret, "box"), iv);
  const locked = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), locked]).toString("base64");
}

export function unseal<T>(secret: string, box: string): T | null {
  try {
    const bytes = Buffer.from(box, "base64");
    const decipher = createDecipheriv("aes-256-gcm", keyFor(secret, "box"), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}
