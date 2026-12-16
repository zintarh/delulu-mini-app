/**
 * Bank details form: pure rules (no I/O), unit-tested in rules.test.ts.
 * The same checks run in the browser (as you type) and on the server (the
 * only ones that count). Nigerian accounts: NUBAN numbers are 10 digits.
 */

export const NIGERIAN_BANKS = [
  "Access Bank",
  "Citibank Nigeria",
  "Ecobank Nigeria",
  "Fidelity Bank",
  "First Bank of Nigeria",
  "First City Monument Bank (FCMB)",
  "Globus Bank",
  "Guaranty Trust Bank (GTBank)",
  "Heritage Bank",
  "Jaiz Bank",
  "Keystone Bank",
  "Kuda Bank",
  "Lotus Bank",
  "Moniepoint MFB",
  "OPay",
  "PalmPay",
  "Parallex Bank",
  "Polaris Bank",
  "Providus Bank",
  "Stanbic IBTC Bank",
  "Standard Chartered Bank",
  "Sterling Bank",
  "SunTrust Bank",
  "Titan Trust Bank",
  "Union Bank of Nigeria",
  "United Bank for Africa (UBA)",
  "Unity Bank",
  "VFD Microfinance Bank",
  "Wema Bank (ALAT)",
  "Zenith Bank",
] as const;

export type BankDetailsInput = {
  fullName: string;
  username: string;
  walletAddress: string;
  accountNumber: string;
  bank: string;
  accountName: string;
};

export type FieldErrors = Partial<Record<keyof BankDetailsInput, string>>;

const NAME = /^[\p{L}][\p{L}\p{M}' .-]*$/u;
const tidy = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Trimmed, single-spaced values; the account number keeps digits only. */
export function normalize(raw: Partial<Record<keyof BankDetailsInput, unknown>>): BankDetailsInput {
  return {
    fullName: tidy(raw.fullName),
    username: tidy(raw.username).replace(/^@+/, ""),
    walletAddress: typeof raw.walletAddress === "string" ? raw.walletAddress.trim().toLowerCase() : "",
    accountNumber: typeof raw.accountNumber === "string" ? raw.accountNumber.replace(/[\s-]/g, "") : "",
    bank: tidy(raw.bank),
    accountName: tidy(raw.accountName),
  };
}

function nameError(v: string, label: string): string | undefined {
  if (!v) return `Enter ${label}.`;
  if (v.length < 3) return `${label[0].toUpperCase()}${label.slice(1)} is too short.`;
  if (v.length > 80) return `${label[0].toUpperCase()}${label.slice(1)} is too long.`;
  if (!NAME.test(v)) return "Use letters only (spaces, - and ' are fine).";
  if (!v.includes(" ")) return "Enter at least two names.";
  return undefined;
}

/** Every problem, keyed by field. Empty object = valid. */
export function validate(v: BankDetailsInput): FieldErrors {
  const e: FieldErrors = {};
  const n = nameError(v.fullName, "your full name");
  if (n) e.fullName = n;

  if (!v.username) e.username = "Enter your Delulu username.";
  else if (v.username.length < 2 || v.username.length > 30) e.username = "Usernames are 2 to 30 characters.";
  else if (!/^[A-Za-z0-9_.]+$/.test(v.username)) e.username = "Letters, numbers, _ and . only.";

  if (!v.walletAddress) e.walletAddress = "Enter your wallet address.";
  else if (!/^0x[0-9a-f]{40}$/.test(v.walletAddress)) e.walletAddress = "A wallet address starts with 0x and has 42 characters.";
  else if (/^0x0{40}$/.test(v.walletAddress)) e.walletAddress = "Enter your own wallet address.";

  if (!v.accountNumber) e.accountNumber = "Enter your account number.";
  else if (!/^\d+$/.test(v.accountNumber)) e.accountNumber = "Use numbers only.";
  else if (v.accountNumber.length !== 10) e.accountNumber = "Nigerian account numbers have 10 digits.";
  else if (/^(\d)\1{9}$/.test(v.accountNumber)) e.accountNumber = "Enter a real account number.";

  if (!v.bank) e.bank = "Choose your bank.";
  else if (!(NIGERIAN_BANKS as readonly string[]).includes(v.bank)) e.bank = "Choose a bank from the list.";

  const a = nameError(v.accountName, "the account name");
  if (a) e.accountName = a;
  return e;
}

/** Same account name, ignoring case and spacing ("ADA  obi" = "Ada Obi"). */
export function sameAccountName(a: string, b: string): boolean {
  const n = (v: string) => v.replace(/\s+/g, " ").trim().toLowerCase();
  return n(a) === n(b);
}

/** An entry already has a wallet: its own column, or the pre-migration "0x… @name" in address. */
export function entryHasWallet(row: { wallet_address?: string | null; address?: string | null }): boolean {
  return !!row.wallet_address || /^0x[0-9a-f]{40} @/.test(row.address ?? "");
}

/** What the public list shows of an account number: the last 4 digits. */
export function maskAccount(n: string): string {
  return `••••••${n.slice(-4)}`;
}
