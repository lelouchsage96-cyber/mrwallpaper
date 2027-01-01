import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { MwMark } from "@/components/mw-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  GROK_PROVIDERS,
  authClient,
  authEnabled,
  brokerAuthEnabled,
  googleAuthEnabled,
  signIn,
  signInGoogle,
} from "@/lib/auth/client";
import { setFirstPassword } from "@/lib/auth/first-password";
import { brand } from "@/lib/brand";
import { t } from "@/lib/i18n/en";
import { safeNextPath } from "@/lib/next-path";
import { CONNECT_PATH } from "@/lib/pro/join";
import { noindexHead } from "@/lib/seo";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

type LoginSearch = { next?: string; error?: string };

/** What a failed Google sign-in says; the provider sends its code back here. */
function signInErrorText(code: string | undefined): string | null {
  if (!code) return null;
  if (code === "account_not_linked") {
    return "That email already has an account here, but it was never confirmed. Get a code by email once, and Google will work too.";
  }
  if (code === "access_denied") return null;
  return "Sign-in didn’t finish. Please try again.";
}

/** What a code that was not sent or not accepted says. */
function codeErrorText(err: { code?: string; status?: number }): string {
  switch (err.code) {
    case "CODE_WAIT":
      return "A code was just sent. Please wait a minute before asking for another.";
    case "CODE_LIMIT":
      return "Too many codes were sent today. Use Google or your password, or try again tomorrow.";
    case "CODE_NOT_SENT":
      return "The email could not be sent. Please try again in a minute.";
    case "INVALID_EMAIL":
      return "Check your email address.";
    case "INVALID_OTP":
      return "That code is not right. Check the newest email from us.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many wrong tries. Send a new code.";
    default:
      return err.status === 429 ? "Too many tries. Please wait a minute." : t.auth.error;
  }
}

const RESEND_SECONDS = 60;

type Mode = "signin" | "signup" | "reset" | "code" | "verify";

const HEADINGS: Record<Mode, string> = {
  signin: t.auth.title,
  signup: t.auth.needAccount,
  reset: t.auth.resetTitle,
  code: t.auth.codeTitle,
  verify: t.auth.verifyTitle,
};

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): LoginSearch => ({
    next: safeNextPath(s.next),
    error: typeof s.error === "string" ? s.error : undefined,
  }),
  head: () => noindexHead(`Sign in | ${brand.name}`, "/login"),
  component: Login,
});

function Login() {
  const { next, error: signInError } = Route.useSearch();
  // A failed sign-in comes back here, and must still remember where to go.
  const errorCallbackURL = `/login?next=${encodeURIComponent(next ?? "/app")}`;
  const { user: currentUser, isPending: sessionPending } = useCurrentUserState();
  const [mode, setMode] = useState<Mode>(signInError === "account_not_linked" ? "code" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(() => signInErrorText(signInError));
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [signedInNote, setSignedInNote] = useState<string | null>(null);
  // Saving the first password comes after the code signs in: don't leave early.
  const finishing = useRef(false);

  const switchMode = useCallback((to: Mode) => {
    setMode(to);
    setError(null);
    setInfo(null);
    setCode("");
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (sessionPending || !currentUser || finishing.current) return;
    // A signed-in visitor should never be shown a second sign-in form.
    window.location.replace(next ?? "/app");
  }, [currentUser, next, sessionPending]);

  /** Emails a code and shows the box to type it in. */
  async function sendCode() {
    const { error: err } = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "sign-in" });
    // "Wait" means a code went out moments ago, so the box is still the right place.
    if (err && !(err.code === "CODE_WAIT" && mode !== "verify")) {
      setError(codeErrorText(err));
      return;
    }
    setMode("verify");
    setCode("");
    setResendIn(RESEND_SECONDS);
  }

  async function onCode(value: string) {
    if (finishing.current) return;
    finishing.current = true;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const { error: err } = await authClient.signIn.emailOtp({
        email: email.trim(),
        otp: value,
        // Only used when this makes a new account.
        name: name.trim() || email.split("@")[0] || "Member",
      });
      if (err) {
        finishing.current = false;
        setCode("");
        setError(codeErrorText(err));
        setBusy(false);
        return;
      }
      if (password) {
        const saved = await setFirstPassword({ data: { password } }).catch((e: unknown) => {
          console.error("[auth] first password", e);
          return { status: "failed" as const };
        });
        if (saved.status !== "saved") {
          setSignedInNote(
            saved.status === "kept"
              ? "You already had an account with this email, so we signed you in. Your password from before has not changed."
              : "You are signed in, but your password could not be saved. Use a code next time, or set one with “Forgot password?”.",
          );
          return;
        }
      }
      window.location.assign(next ?? "/app");
    } catch (err) {
      console.error("[auth] code", err);
      finishing.current = false;
      setError(t.auth.error);
      setBusy(false);
    }
  }

  async function onEmail(e: FormEvent) {
    e.preventDefault();
    if (mode === "verify") {
      if (code.length === 6) void onCode(code);
      return;
    }
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      // A new account confirms its email first; the password is saved after that.
      if (mode === "code" || mode === "signup") {
        await sendCode();
        return;
      }
      if (mode === "reset") {
        // Better Auth sends the secure token to this same-origin completion page.
        const redirectTo = `${window.location.origin}/reset-password`;
        const { error: err } = await authClient.requestPasswordReset({ email, redirectTo });
        if (err) throw new Error(err.message ?? "Reset request failed");
        setInfo("If an account exists for that email, a password reset link has been sent.");
        return;
      }
      const { error: err } = await authClient.signIn.email({ email, password });
      if (err?.code === "EMAIL_NOT_VERIFIED") {
        // An older account whose email was never confirmed: a code, just once.
        await sendCode();
        return;
      }
      if (err) throw new Error(err.message);
      // Verify the cookie-backed session before leaving /login, then do a hard
      // navigation so every mounted useSession() consumer starts from fresh state.
      const session = await authClient.getSession({ query: { disableCookieCache: true } });
      if (!session.data?.user) throw new Error("Session was not established");
      window.location.assign(next ?? "/app");
    } catch (err) {
      console.error("[auth] email", err);
      setError(mode === "signin" ? t.auth.invalid : mode === "reset" ? "Could not send the reset email. Please try again." : t.auth.error);
    } finally {
      setBusy(false);
    }
  }

  async function onGoogle() {
    setError(null);
    setBusy(true);
    try {
      await signInGoogle({ callbackURL: next ?? "/app", errorCallbackURL });
    } catch (err) {
      console.error("[auth] google", err);
      setError("Google sign-in is not available yet. You can use email and password.");
      setBusy(false);
    }
  }

  const showSocial = (googleAuthEnabled || brokerAuthEnabled) && mode !== "verify";

  if (signedInNote) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
        <MwMark className="size-12" />
        <h1 className="mt-6 font-display text-4xl text-fg">{t.auth.signedIn}</h1>
        <p className="mt-2 text-sm text-muted">{signedInNote}</p>
        <Button className="mt-8 w-full" onClick={() => window.location.assign(next ?? "/app")}>
          {t.auth.carryOn}
        </Button>
      </main>
    );
  }

  if (sessionPending || currentUser) {
    return (
      <main className="grid min-h-dvh place-items-center px-6">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <MwMark className="size-12" />
      <h1 className="mt-6 font-display text-4xl text-fg">
        {HEADINGS[mode]}
      </h1>
      {next?.startsWith(CONNECT_PATH) ? (
        <p className="mt-3 rounded-[16px] bg-brand/12 px-4 py-3 text-sm leading-relaxed text-fg ring-1 ring-brand/35">
          Sign in first, and Patreon opens next to connect your membership. No account here yet? It’s free.
        </p>
      ) : null}
      <p className="mt-2 text-sm text-muted">
        {mode === "reset" ? (
          t.auth.resetHint
        ) : mode === "code" ? (
          t.auth.codeHint
        ) : mode === "verify" ? (
          <>
            We sent a 6-digit code to <span className="break-all text-fg">{email.trim()}</span>. It works for 10
            minutes. Check spam if you don’t see it.
          </>
        ) : (
          t.auth.subtitle
        )}
      </p>

      {authEnabled && showSocial ? (
        <div className="mt-8 space-y-3">
          {googleAuthEnabled ? (
            <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void onGoogle()}>
              {t.auth.continueWith} Google
            </Button>
          ) : null}
          {brokerAuthEnabled
            ? GROK_PROVIDERS.map((p) => (
                <Button
                  key={p.providerId}
                  variant="secondary"
                  className="w-full"
                  disabled={busy}
                  onClick={() =>
                    void signIn(p.providerId, {
                      callbackURL: next ?? "/app",
                      errorCallbackURL,
                    }).catch((err) => {
                      console.error("[auth] broker", err);
                      setError("This sign-in method is not available.");
                    })
                  }
                >
                  {t.auth.continueWith} {p.label}
                </Button>
              ))
            : null}
        </div>
      ) : null}

      {showSocial ? (
        <p className="my-6 text-center text-xs uppercase tracking-[0.18em] text-subtle">
          {t.auth.orEmail}
        </p>
      ) : null}

      <form className="mt-6 space-y-3" onSubmit={(e) => void onEmail(e)}>
        {mode === "signup" ? (
          <Input
            name="name"
            autoComplete="name"
            placeholder={t.auth.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        ) : null}
        {mode === "verify" ? (
          <Input
            key="code"
            name="code"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            aria-label={t.auth.code}
            placeholder="000000"
            className="h-14 text-center font-mono text-2xl tracking-[0.4em]"
            value={code}
            readOnly={busy}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(digits);
              if (digits.length === 6) void onCode(digits);
            }}
          />
        ) : (
          <Input
            key="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder={t.auth.email}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
        {mode === "signin" || mode === "signup" ? (
          <Input
            name="password"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
            minLength={8}
            placeholder={t.auth.password}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        ) : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        {info ? <p className="text-sm text-muted">{info}</p> : null}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy
            ? "Working…"
            : mode === "reset"
              ? t.auth.resetSend
              : mode === "signup"
                ? t.auth.signUp
                : mode === "code"
                  ? t.auth.codeSend
                  : t.auth.signIn}
        </Button>
        {mode === "signin" ? (
          <Button type="button" variant="secondary" className="w-full" disabled={busy} onClick={() => switchMode("code")}>
            {t.auth.codeInstead}
          </Button>
        ) : null}
      </form>

      <div className="mt-6 space-y-2 text-center text-sm text-muted">
        {mode === "signin" ? (
          <>
            <button type="button" className="min-h-11 text-fg" onClick={() => switchMode("reset")}>
              {t.auth.forgot}
            </button>
            <p>
              {t.auth.noAccount}{" "}
              <button type="button" className="text-fg underline-offset-4 hover:underline" onClick={() => switchMode("signup")}>
                {t.auth.signUp}
              </button>
            </p>
          </>
        ) : mode === "verify" ? (
          <>
            <button
              type="button"
              className="min-h-11 text-fg disabled:text-subtle"
              disabled={busy || resendIn > 0}
              onClick={() => {
                setError(null);
                setBusy(true);
                void sendCode()
                  .catch(() => setError(t.auth.error))
                  .finally(() => setBusy(false));
              }}
            >
              {resendIn > 0 ? `${t.auth.codeAgain} in ${resendIn}s` : t.auth.codeAgain}
            </button>
            <p>
              <button type="button" className="min-h-11 text-fg" disabled={busy} onClick={() => switchMode("code")}>
                {t.auth.otherEmail}
              </button>
            </p>
          </>
        ) : mode === "code" ? (
          <button type="button" className="min-h-11 text-fg" onClick={() => switchMode("signin")}>
            {t.auth.usePassword}
          </button>
        ) : (
          <p>
            {t.auth.hasAccount}{" "}
            <button type="button" className="text-fg underline-offset-4 hover:underline" onClick={() => switchMode("signin")}>
              {t.auth.signIn}
            </button>
          </p>
        )}
        <Link to="/app" className="block min-h-11 pt-2 text-muted hover:text-fg">
          {t.auth.guest}
        </Link>
      </div>

      <p className="mt-8 text-center text-xs text-subtle">
        {brand.name}. {brand.tagline}
      </p>
    </main>
  );
}
