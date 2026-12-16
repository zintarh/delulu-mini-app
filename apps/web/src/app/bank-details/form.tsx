"use client";

import { useRef, useState } from "react";
import { Turnstile, TURNSTILE_SITE_KEY, type TurnstileHandle } from "@/components/turnstile";
import { NIGERIAN_BANKS, normalize, validate, type BankDetailsInput, type FieldErrors } from "@/lib/bank-details/rules";

type Key = keyof BankDetailsInput;

const EMPTY: BankDetailsInput = { fullName: "", username: "", walletAddress: "", accountNumber: "", bank: "", accountName: "" };
const ALL_TOUCHED: Record<Key, boolean> = { fullName: true, username: true, walletAddress: true, accountNumber: true, bank: true, accountName: true };

const FIELDS: { key: Key; label: string; hint?: string; placeholder: string; auto?: string; mono?: boolean }[] = [
  { key: "fullName", label: "Full name", placeholder: "Ada Obi", auto: "name" },
  { key: "username", label: "Delulu username", placeholder: "@ada", auto: "username" },
  { key: "walletAddress", label: "Wallet address", hint: "The wallet you use on Delulu", placeholder: "0x…", mono: true },
  { key: "bank", label: "Bank", placeholder: "Choose your bank" },
  { key: "accountNumber", label: "Account number", hint: "10 digits", placeholder: "0123456789", mono: true },
  { key: "accountName", label: "Account name", hint: "As it shows on your bank account", placeholder: "Ada Obi" },
];

const input =
  "w-full rounded-xl border bg-white px-3.5 py-3 text-[15px] text-[#161615] placeholder:text-[#a8a8a0] outline-none transition focus:border-[#161615] focus:ring-4 focus:ring-[#161615]/5";

export function BankDetailsForm() {
  const [values, setValues] = useState<BankDetailsInput>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<"saved" | "updated" | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);

  // A server error only covers its field until that field is edited.
  const errors: FieldErrors = { ...validate(normalize(values)) };
  for (const [k, v] of Object.entries(serverErrors)) if (v) errors[k as Key] = v;
  const show = (k: Key) => (touched[k] ? errors[k] : undefined);

  const set = (k: Key, v: string) => {
    setValues((s) => ({ ...s, [k]: k === "accountNumber" ? v.replace(/\D/g, "").slice(0, 10) : v }));
    setServerErrors((s) => ({ ...s, [k]: undefined }));
    setMessage(null);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(ALL_TOUCHED);
    if (Object.keys(validate(normalize(values))).length) {
      setMessage("Check the highlighted fields.");
      return;
    }
    if (TURNSTILE_SITE_KEY && !captcha) {
      setMessage("Please complete the check below.");
      return;
    }
    setSending(true);
    setMessage(null);
    try {
      const res = await fetch("/api/bank-details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, captchaToken: captcha }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDone(data.updated ? "updated" : "saved");
        return;
      }
      setServerErrors(data.errors ?? {});
      setMessage(data.error ?? "Could not save. Please try again.");
    } catch {
      setMessage("No connection. Check your internet and try again.");
    } finally {
      setSending(false);
      turnstile.current?.reset();
      setCaptcha(null);
    }
  }

  if (done) {
    return (
      <div className="flex flex-col items-center py-8 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e8f5ee] text-2xl text-[#157041]" aria-hidden>✓</span>
        <h2 className="mt-4 text-xl font-bold tracking-tight">All done</h2>
        <p className="mt-1.5 max-w-xs text-[15px] text-[#6b6b64]">
          Thanks, {normalize(values).fullName.split(" ")[0]}. Your details were {done === "updated" ? "updated" : "saved"}.
        </p>
        <button type="button" onClick={() => { setValues(EMPTY); setTouched({}); setDone(null); }} className="mt-6 text-sm font-semibold text-[#161615] underline underline-offset-4">
          Add another
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {FIELDS.map((f) => {
        const err = show(f.key);
        const id = `bd-${f.key}`;
        const border = err ? "border-[#d64545]" : "border-[#e4e4de]";
        const common = {
          id,
          "aria-invalid": !!err,
          "aria-describedby": err ? `${id}-err` : undefined,
          onBlur: () => setTouched((t) => ({ ...t, [f.key]: true })),
        };
        return (
          <div key={f.key}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label htmlFor={id} className="text-sm font-semibold text-[#161615]">{f.label}</label>
              {f.key === "accountNumber" ? (
                <span className="text-xs tabular-nums text-[#8a8a82]">{values.accountNumber.length}/10</span>
              ) : f.hint ? (
                <span className="text-xs text-[#8a8a82]">{f.hint}</span>
              ) : null}
            </div>
            {f.key === "bank" ? (
              <select
                {...common}
                value={values.bank}
                onChange={(e) => set("bank", e.target.value)}
                className={`${input} ${border} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 12 12%22><path d=%22M2 4l4 4 4-4%22 fill=%22none%22 stroke=%22%238a8a82%22 stroke-width=%221.6%22/></svg>')] bg-[length:12px] bg-[right_14px_center] bg-no-repeat pr-10 ${values.bank ? "" : "text-[#a8a8a0]"}`}
              >
                <option value="" disabled>{f.placeholder}</option>
                {NIGERIAN_BANKS.map((b) => <option key={b} value={b} className="text-[#161615]">{b}</option>)}
              </select>
            ) : (
              <input
                {...common}
                value={values[f.key]}
                placeholder={f.placeholder}
                autoComplete={f.auto ?? "off"}
                autoCapitalize={f.key === "walletAddress" || f.key === "username" ? "none" : undefined}
                spellCheck={false}
                inputMode={f.key === "accountNumber" ? "numeric" : "text"}
                maxLength={f.key === "accountNumber" ? 10 : f.key === "walletAddress" ? 42 : 80}
                onChange={(e) => set(f.key, e.target.value)}
                className={`${input} ${border} ${f.mono ? "font-mono text-[14px]" : ""}`}
              />
            )}
            {err ? <p id={`${id}-err`} className="mt-1.5 text-[13px] text-[#c23b3b]">{err}</p> : null}
          </div>
        );
      })}

      {TURNSTILE_SITE_KEY ? <Turnstile ref={turnstile} onToken={setCaptcha} className="flex justify-center" /> : null}

      {message ? <p role="alert" className="rounded-xl bg-[#fdf0f0] px-3.5 py-2.5 text-sm text-[#a12f2f]">{message}</p> : null}

      <button
        type="submit"
        disabled={sending}
        className="w-full rounded-xl bg-[#161615] py-3.5 text-[15px] font-semibold text-white transition hover:bg-[#2a2a28] active:scale-[0.99] disabled:opacity-60"
      >
        {sending ? "Saving…" : "Submit"}
      </button>
    </form>
  );
}
