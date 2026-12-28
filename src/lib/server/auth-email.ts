const env = (key: string): string => process.env[key]?.trim() || "";

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  })[ch] || ch);
}

export function passwordResetEmailConfigured(): boolean {
  return Boolean(env("RESEND_API_KEY") && env("RESET_EMAIL_FROM"));
}

export async function sendPasswordResetEmail(opts: {
  to: string;
  name?: string | null;
  resetUrl: string;
}): Promise<void> {
  const apiKey = env("RESEND_API_KEY");
  const from = env("RESET_EMAIL_FROM");
  if (!apiKey || !from) {
    console.error("[auth-email] Password reset email is not configured: set RESEND_API_KEY and RESET_EMAIL_FROM");
    return;
  }

  const safeName = escapeHtml(opts.name?.trim() || "there");
  const safeUrl = escapeHtml(opts.resetUrl);
  const subject = "Reset your MrWallpaper password";
  const text = `Hi ${opts.name?.trim() || "there"},\n\nUse this link to reset your MrWallpaper password:\n${opts.resetUrl}\n\nThis link expires in 1 hour. If you did not request a reset, you can ignore this email.\n`;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f6f6f6;margin:0;padding:32px;color:#111"><div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:32px"><h1 style="margin:0 0 16px;font-size:28px">Reset your password</h1><p>Hi ${safeName},</p><p>Use the button below to choose a new password for your MrWallpaper account.</p><p style="margin:28px 0"><a href="${safeUrl}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px">Reset password</a></p><p style="font-size:13px;color:#666">This link expires in 1 hour. If you did not request this reset, you can ignore this email.</p></div></body></html>`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ from, to: [opts.to], subject, html, text }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(`[auth-email] Resend failed (${response.status}) ${detail.slice(0, 300)}`);
    throw new Error("Password reset email could not be sent");
  }
}


export async function sendAccountDeletionEmail(opts: {
  to: string;
  name?: string | null;
  deleteUrl: string;
}): Promise<void> {
  const apiKey = env("RESEND_API_KEY");
  const from = env("RESET_EMAIL_FROM");
  if (!apiKey || !from) {
    throw new Error("Account deletion email is not configured");
  }

  const safeName = escapeHtml(opts.name?.trim() || "there");
  const safeUrl = escapeHtml(opts.deleteUrl);
  const subject = "Confirm deletion of your MrWallpaper account";
  const text = `Hi ${opts.name?.trim() || "there"},\n\nOpen this link to permanently delete your MrWallpaper account:\n${opts.deleteUrl}\n\nIf you did not request this, you can ignore this email.\n`;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f6f6f6;margin:0;padding:32px;color:#111"><div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:32px"><h1 style="margin:0 0 16px;font-size:28px">Delete your account?</h1><p>Hi ${safeName},</p><p>This link permanently deletes your MrWallpaper account and personal app data.</p><p style="margin:28px 0"><a href="${safeUrl}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px">Delete account</a></p><p style="font-size:13px;color:#666">If you did not request this, you can ignore this email.</p></div></body></html>`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ from, to: [opts.to], subject, html, text }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(`[auth-email] Account deletion email failed (${response.status}) ${detail.slice(0, 300)}`);
    throw new Error("Account deletion email could not be sent");
  }
}

export async function sendSignInCodeEmail(opts: { to: string; code: string; minutes: number }): Promise<void> {
  const apiKey = env("RESEND_API_KEY");
  const from = env("RESET_EMAIL_FROM");
  if (!apiKey || !from) throw new Error("Sign-in code email is not configured");

  const code = escapeHtml(opts.code);
  const subject = `${opts.code} is your MrWallpaper code`;
  const text = `Your MrWallpaper code is ${opts.code}\n\nType it on the page where you asked for it. It works once and expires in ${opts.minutes} minutes.\n\nMrWallpaper will never ask you for this code. If you did not ask for it, you can ignore this email.\n`;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f6f6f6;margin:0;padding:32px;color:#111"><div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:32px"><h1 style="margin:0 0 16px;font-size:28px">Your sign-in code</h1><p>Type this code on the page where you asked for it.</p><p style="margin:28px 0;font-size:36px;font-weight:bold;letter-spacing:8px">${code}</p><p style="font-size:13px;color:#666">It works once and expires in ${opts.minutes} minutes. MrWallpaper will never ask you for this code. If you did not ask for it, you can ignore this email.</p></div></body></html>`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ from, to: [opts.to], subject, html, text }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(`[auth-email] Sign-in code email failed (${response.status}) ${detail.slice(0, 300)}`);
    throw new Error("Sign-in code email could not be sent");
  }
}
