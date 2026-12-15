import type { Metadata } from "next";
import Link from "next/link";
import { BankDetailsForm } from "./form";

export const metadata: Metadata = {
  title: "Add your bank details · Delulu",
  description: "Send your name, address and bank account so we can pay you.",
};

export default function BankDetailsPage() {
  return (
    <main className="min-h-dvh bg-[#f6c324] px-4 py-8 font-body text-[#161615] sm:py-12">
      <div className="mx-auto max-w-md">
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <img src="/brand/lulu.svg" alt="" className="h-11 w-11 rounded-2xl border-[3px] border-[#161615] bg-white" />
          <span className="font-display text-2xl font-black tracking-tight">delulu</span>
        </div>
        <section className="rounded-[28px] border-[3px] border-[#161615] bg-white p-5 shadow-[0_6px_0_#161615] sm:p-7">
          <h1 className="font-display text-3xl font-black leading-tight tracking-tight">Add your bank details</h1>
          <p className="mt-1.5 mb-6 font-bold text-[#5c5c56]">Takes a minute. No sign-up needed.</p>
          <BankDetailsForm />
        </section>
        <p className="mt-5 text-center text-sm font-bold">
          <Link href="/bank-details/entries" className="underline">See who&apos;s on the list</Link>
        </p>
        <p className="mt-2 text-center text-xs font-bold text-[#5c4a12]">
          The public list shows names, banks and the last 4 digits only. Your address and full account number stay private.
        </p>
      </div>
    </main>
  );
}
