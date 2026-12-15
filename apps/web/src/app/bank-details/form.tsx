"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Turnstile, TURNSTILE_SITE_KEY, type TurnstileHandle } from "@/components/turnstile";
import { NIGERIAN_BANKS, normalize, validate, type BankDetailsInput, type FieldErrors } from "@/lib/bank-details/rules";

const EMPTY: BankDetailsInput = { fullName: "", address: "", accountNumber: "", bank: "", accountName: "" };

const FIELDS: { key: keyof BankDetailsInput; label: string; hint?: string; placeholder: string; auto?: string }[] = [
  { key: "fullName", label: "Full name", placeholder: "Ada Obi", auto: "name" },
  { key: "address", label: "Address", hint: "Street, city and state", placeholder: "12 Allen Avenue, Ikeja, Lagos", auto: "street-address" },
  { key: "bank", label: "Bank", placeholder: "Choose your bank" },
  { key: "accountNumber", label: "Account number", hint: "10 digits", placeholder: "0123456789" },
  { key: "accountName", label: "Account name", hint: "As it appears on your bank account", placeholder: "Ada Obi" },
];

const box =
  "w-full rounded-2xl border-2 bg-white px-4 py-3 text-base font-bold text-[#161615] placeholder:font-semibold placeholder:text-[#a3a39b] outline-none transition focus:border-[#161615] focus:shadow-[0_3px_0_#161615]";

export function BankDetailsForm() {
  const [values, setValues] = useState<BankDetailsInput>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<keyof BankDetailsInput, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);

  // A server error only covers its field until that field is edited (set() clears it to undefined).
  const errors: FieldErrors = { ...validate(normalize(values)) };
  for (const [k, v] of Object.entries(serverErrors)) if (v) errors[k as keyof BankDetailsInput] = v;
  const show = (k: keyof BankDetailsInput) => (touched[k] ? errors[k] : undefined);

  const set = (k: keyof BankDetailsInput, v: string) => {
    setValues((s) => ({ ...s, [k]: k === "accountNumber" ? v.replace(/\D/g, "").slice(0, 10) : v }));
    setServerErrors((s) => ({ ...s, [k]: undefined }));
    setMessage(null);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ fullName: true, address: true, accountNumber: true, bank: true, accountName: true });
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
        setDone(true);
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
      <div className="flex flex-col items-center py-6 text-center">
        <img src="/brand/lulu.svg" alt="" className="h-24 w-24 animate-bounce motion-reduce:animate-none" />
        <h2 className="mt-4 font-display text-3xl font-black tracking-tight">You&apos;re on the list!</h2>
        <p className="mt-2 max-w-xs font-bold text-[#5c5c56]">Thanks, {normalize(values).fullName.split(" ")[0]}. Your details were saved.</p>
        <Link href="/bank-details/entries" className="mt-6 rounded-2xl bg-[#161615] px-6 py-3 font-black text-white shadow-[0_4px_0_#f6c324]">
          See the list
        </Link>
        <button type="button" onClick={() => { setValues(EMPTY); setTouched({}); setDone(false); }} className="mt-3 font-bold text-[#5c5c56] underline">
          Add another
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {FIELDS.map((f) => {
        const err = show(f.key);
        const id = `bd-${f.key}`;
        const border = err ? "border-[#d64545]" : "border-[#d9d9d2]";
        return (
          <div key={f.key}>
            <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm font-black">
              <span>{f.label}</span>
              {f.key === "accountNumber" ? (
                <span className={values.accountNumber.length === 10 ? "text-[#157041]" : "text-[#8a8a82]"}>{values.accountNumber.length}/10</span>
              ) : f.hint ? (
                <span className="text-xs font-bold text-[#8a8a82]">{f.hint}</span>
              ) : null}
            </label>
            <div className="mt-1.5">
              {f.key === "bank" ? (
                <select
                  id={id}
                  value={values.bank}
                  onChange={(e) => set("bank", e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, bank: true }))}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-err` : undefined}
                  className={`${box} ${border} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2214%22 height=%2214%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23161615%22 stroke-width=%223%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_1rem_center] bg-no-repeat pr-10 ${values.bank ? "" : "text-[#a3a39b]"}`}
                >
                  <option value="">{f.placeholder}</option>
                  {NIGERIAN_BANKS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              ) : f.key === "address" ? (
                <textarea
                  id={id}
                  rows={2}
                  value={values.address}
                  placeholder={f.placeholder}
                  autoComplete={f.auto}
                  maxLength={200}
                  onChange={(e) => set("address", e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, address: true }))}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-err` : undefined}
                  className={`${box} ${border} resize-none`}
                />
              ) : (
                <input
                  id={id}
                  value={values[f.key]}
                  placeholder={f.placeholder}
                  autoComplete={f.auto ?? "off"}
                  inputMode={f.key === "accountNumber" ? "numeric" : "text"}
                  maxLength={f.key === "accountNumber" ? 10 : 80}
                  onChange={(e) => set(f.key, e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, [f.key]: true }))}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-err` : undefined}
                  className={`${box} ${border} ${f.key === "accountNumber" ? "tracking-[0.2em]" : ""}`}
                />
              )}
            </div>
            {err ? (
              <p id={`${id}-err`} className="mt-1.5 text-sm font-bold text-[#d64545]">{err}</p>
            ) : null}
          </div>
        );
      })}

      {TURNSTILE_SITE_KEY ? <Turnstile ref={turnstile} onToken={setCaptcha} className="flex justify-center" /> : null}

      {message ? (
        <p role="alert" className="rounded-2xl bg-[#fdecec] px-4 py-3 text-sm font-bold text-[#a12f2f]">{message}</p>
      ) : null}

      <button
        type="submit"
        disabled={sending}
        className="w-full rounded-2xl border-[3px] border-[#161615] bg-[#f6c324] py-3.5 font-display text-lg font-black text-[#161615] shadow-[0_5px_0_#161615] transition active:translate-y-1 active:shadow-[0_1px_0_#161615] disabled:opacity-60"
      >
        {sending ? "Saving…" : "Submit my details"}
      </button>
    </form>
  );
}
