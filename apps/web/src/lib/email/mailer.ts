import { Resend } from "resend";

/**
 * Every email Delulu sends goes through here. Brevo first (free: 300 a day),
 * Resend as the fallback (free: 100 a day) when Brevo isn't set up, errors, or
 * hits its daily limit. Same shape as the Resend SDK (`emails.send`,
 * `batch.send`, `{ data, error }`), so call sites didn't change.
 *
 * Env: BREVO_API_KEY (main), RESEND_API_KEY (fallback), RESEND_FROM_EMAIL (sender;
 * its domain must be verified in both).
 */

export type MailMessage = {
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string | string[];
  headers?: Record<string, string>;
};
type MailError = { message: string; name: string };
type SendResult = { data: { id: string } | null; error: MailError | null };

/**
 * Automatic emails (daily reminders, nudges, welcome, reward notices, signup-idle).
 * Off since 11 Dec 2026: the free plan is 300 a day, kept for announcements sent by
 * hand from the dashboard. Reminders go out as push notifications instead. Flip to
 * true to bring them back.
 */
export const AUTOMATED_EMAILS_ON = false;

/** Every link to the app in an email gets ?from=email, so the app can offer to install itself. */
export function tagAppLinks(html: string): string {
  return html.replace(/href="(https:\/\/(?:www\.|app\.)?staydelulu\.xyz[^"#]*)(#[^"]*)?"/g, (_m, url: string, hash = "") => {
    if (/[?&]from=/.test(url)) return `href="${url}${hash}"`;
    return `href="${url}${url.includes("?") ? "&" : "?"}from=email${hash}"`;
  });
}

/** The key that decides whether email is on at all: either provider will do. */
export const emailApiKey = () => process.env.BREVO_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim() || "";

/** "Name <a@b.c>" or "a@b.c" → Brevo's { name, email }. */
export function parseAddress(s: string): { name?: string; email: string } {
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<\s*([^>]+)\s*>\s*$/);
  if (m) return m[1].trim() ? { name: m[1].trim(), email: m[2].trim() } : { email: m[2].trim() };
  return { email: s.trim() };
}

const list = (v: string | string[]) => (Array.isArray(v) ? v : [v]);

async function sendBrevo(key: string, m: MailMessage): Promise<SendResult> {
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: parseAddress(m.from),
        to: list(m.to).map(parseAddress),
        subject: m.subject,
        ...(m.html ? { htmlContent: m.html } : {}),
        ...(m.text ? { textContent: m.text } : {}),
        ...(m.replyTo ? { replyTo: parseAddress(list(m.replyTo)[0]) } : {}),
        ...(m.headers && Object.keys(m.headers).length ? { headers: m.headers } : {}),
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
    if (!res.ok) return { data: null, error: { name: `brevo_${j.code ?? res.status}`, message: j.message ?? `Brevo ${res.status}` } };
    return { data: { id: j.messageId ?? "" }, error: null };
  } catch (e) {
    return { data: null, error: { name: "brevo_network", message: e instanceof Error ? e.message : String(e) } };
  }
}

async function sendResend(key: string, m: MailMessage): Promise<SendResult> {
  const { data, error } = await new Resend(key).emails.send(m as Parameters<Resend["emails"]["send"]>[0]);
  return { data: data ? { id: data.id } : null, error: error ? { name: error.name, message: error.message } : null };
}

/**
 * Only announcements go out (11 Dec 2026): emails sent by hand from the dashboard
 * (Broadcast, Send email, Win-back) and the guarded test route. Anything else — a
 * reminder, nudge, welcome, reward notice, friend invite, alert — is skipped here,
 * quietly, so the flow that triggered it carries on. AUTOMATED_EMAILS_ON reopens it.
 */
let skippedLogged = 0;
export async function sendEmail(input: MailMessage, opts: { announcement?: boolean } = {}): Promise<SendResult> {
  if (!opts.announcement && !AUTOMATED_EMAILS_ON) {
    if (skippedLogged++ < 3) console.info("[email] skipped (only announcements are sent):", input.subject.slice(0, 80));
    return { data: { id: "skipped" }, error: null };
  }
  const m = input.html ? { ...input, html: tagAppLinks(input.html) } : input;
  const brevo = process.env.BREVO_API_KEY?.trim();
  const resend = process.env.RESEND_API_KEY?.trim();
  if (!brevo && !resend) return { data: null, error: { name: "not_configured", message: "No email provider set (BREVO_API_KEY / RESEND_API_KEY)." } };
  if (brevo) {
    const r = await sendBrevo(brevo, m);
    if (!r.error || !resend) return r;
    console.warn("[email] Brevo failed, trying Resend:", r.error.name, r.error.message);
  }
  return sendResend(resend!, m);
}

/**
 * Drop-in for `new Resend(key)`: the key is ignored, the providers come from env.
 * Pass { announcement: true } only from the screens that send announcements by hand.
 */
export class Mailer {
  private announcement: boolean;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  constructor(_key?: string, opts: { announcement?: boolean } = {}) {
    this.announcement = !!opts.announcement;
  }
  emails = { send: (m: MailMessage) => sendEmail(m, { announcement: this.announcement }) };
  batch = {
    /** Sends one by one (5 at a time); fails as a whole only if nothing went out. */
    send: async (ms: MailMessage[]) => {
      const out: { id: string }[] = [];
      let firstError: MailError | null = null;
      for (let i = 0; i < ms.length; i += 5) {
        const rs = await Promise.all(ms.slice(i, i + 5).map((m) => sendEmail(m, { announcement: this.announcement })));
        for (const r of rs) {
          out.push({ id: r.data?.id ?? "" });
          if (r.error && !firstError) firstError = r.error;
        }
      }
      const anySent = out.some((x) => x.id);
      return { data: anySent ? { data: out } : null, error: anySent ? null : firstError };
    },
  };
}
