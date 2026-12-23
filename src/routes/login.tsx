import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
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
import { brand } from "@/lib/brand";
import { t } from "@/lib/i18n/en";
import { safeNextPath } from "@/lib/next-path";
import { noindexHead } from "@/lib/seo";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

type LoginSearch = { next?: string; error?: string };

/** What a failed Google sign-in says; the provider sends its code back here. */
function signInErrorText(code: string | undefined): string | null {
  if (!code) return null;
  if (code === "account_not_linked") return "That email already has an account here. Sign in with your email and password.";
  if (code === "access_denied") return null;
  return "Sign-in didn’t finish. Please try again.";
}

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
  const auth = useCurrentUserState();
  const currentUser = auth.user ?? (typeof window !== "undefined" ? (window as unknown as { __testUser?: typeof auth.user }).__testUser : null) ?? null;
  const sessionPending = auth.isPending;
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(() => signInErrorText(signInError));
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (sessionPending || !currentUser) return;
    // A signed-in visitor should never be shown a second sign-in form.
    window.location.replace(next ?? "/app");
  }, [currentUser, next, sessionPending]);

  async function onEmail(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === "reset") {
        // Better Auth sends the secure token to this same-origin completion page.
        const redirectTo = `${window.location.origin}/reset-password`;
        const { error: err } = await authClient.requestPasswordReset({ email, redirectTo });
        if (err) throw new Error(err.message ?? "Reset request failed");
        setInfo("If an account exists for that email, a password reset link has been sent.");
        return;
      }
      if (mode === "signup") {
        const { error: err } = await authClient.signUp.email({
          email,
          password,
          name: name || email.split("@")[0] || "Member",
        });
        if (err) throw new Error(err.message);
      } else {
        const { error: err } = await authClient.signIn.email({ email, password });
        if (err) throw new Error(err.message);
      }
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

  const showSocial = googleAuthEnabled || brokerAuthEnabled;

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
        {mode === "signup" ? t.auth.needAccount : mode === "reset" ? t.auth.resetTitle : t.auth.title}
      </h1>
      <p className="mt-2 text-sm text-muted">
        {mode === "reset" ? t.auth.resetHint : t.auth.subtitle}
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
        <Input
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder={t.auth.email}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {mode !== "reset" ? (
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
          {busy ? "Working…" : mode === "reset" ? t.auth.resetSend : mode === "signup" ? t.auth.signUp : t.auth.signIn}
        </Button>
      </form>

      <div className="mt-6 space-y-2 text-center text-sm text-muted">
        {mode === "signin" ? (
          <>
            <button type="button" className="min-h-11 text-fg" onClick={() => { setMode("reset"); setError(null); setInfo(null); }}>
              {t.auth.forgot}
            </button>
            <p>
              {t.auth.noAccount}{" "}
              <button type="button" className="text-fg underline-offset-4 hover:underline" onClick={() => { setMode("signup"); setError(null); setInfo(null); }}>
                {t.auth.signUp}
              </button>
            </p>
          </>
        ) : (
          <p>
            {t.auth.hasAccount}{" "}
            <button type="button" className="text-fg underline-offset-4 hover:underline" onClick={() => { setMode("signin"); setError(null); setInfo(null); }}>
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
