// Browser: can this player cash out G$ to naira, and what is one G$ worth in
// their bank right now? Shared by the wallet card ("≈ ₦…") and the cash-out
// sheet. Asked once per page view; every caller shares the answer.

import { RATE_QUOTE_G, nairaPerGFromQuote } from "@/lib/cashout/goodcash";

export interface CashOutInfo {
  /** Cash out is switched on and GoodCash answers. */
  enabled: boolean;
  /**
   * Always true since 11 Dec 2026: cash out is open wherever the player is (GoodCash
   * only needs a Nigerian bank account, not a Nigerian connection). Kept so callers
   * didn't change; the location check was ours, not GoodCash's.
   */
  inNigeria: boolean;
  /** Naira per G$ after GoodCash's fees; null if unknown. */
  nairaPerG: number | null;
}

let probe: Promise<{ enabled: boolean; inNigeria: boolean }> | null = null;
let rate: Promise<number | null> | null = null;
let known: { enabled: boolean; inNigeria: boolean } | null = null;
let knownRate: number | null = null;

/** What's already known this page view, without waiting. */
export function peekCashOutInfo(): CashOutInfo | null {
  return known ? { ...known, nairaPerG: knownRate } : null;
}

/** Is cash out on? Fast (no rate). Never rejects. */
export function getCashOutAvailability(): Promise<{ enabled: boolean; inNigeria: boolean }> {
  if (known) return Promise.resolve(known);
  probe ??= fetch("/api/cashout/setup?probe=1")
    .then((r) => r.json() as Promise<{ enabled?: boolean; country?: string | null }>)
    .then((d) => (known = { enabled: !!d.enabled, inNigeria: true }))
    .catch(() => { probe = null; return { enabled: false, inNigeria: true }; });
  return probe;
}

/** Everything, including the live naira rate (one extra request, cached). Never rejects. */
export async function getCashOutInfo(): Promise<CashOutInfo> {
  const a = await getCashOutAvailability();
  if (!a.enabled) return { ...a, nairaPerG: null };
  rate ??= fetch(`/api/cashout/quote?amountG=${RATE_QUOTE_G}`)
    .then((r) => r.json())
    .then((q) => (knownRate = nairaPerGFromQuote(q)))
    .catch(() => { rate = null; return null; });
  return { ...a, nairaPerG: await rate };
}
