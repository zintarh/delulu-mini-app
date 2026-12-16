import type { Metadata } from "next";
import { BankDetailsForm } from "./form";

export const metadata: Metadata = {
  title: "Add your bank details · Delulu",
  description: "Send your bank account and wallet so we can pay you.",
  robots: { index: false, follow: false },
};

export default function BankDetailsPage() {
  return (
    <main className="h-dvh overflow-y-auto bg-[#f7f7f5] px-4 py-10 font-body text-[#161615] sm:py-16">
      <div className="mx-auto max-w-[440px]">
        <div className="mb-8 flex items-center justify-center gap-2">
          <img src="/brand/lulu.svg" alt="" className="h-8 w-8" />
          <span className="text-lg font-bold tracking-tight">delulu</span>
        </div>
        <section className="rounded-2xl border border-[#ecece6] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.04)] sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight">Bank details</h1>
          <p className="mt-1 mb-7 text-[15px] text-[#6b6b64]">
            Takes a minute. No sign-up needed. Sent it before without your wallet? Fill it in again with the same bank details to update it.
          </p>
          <BankDetailsForm />
        </section>
        <p className="mt-5 text-center text-xs text-[#8a8a82]">Your details are private. Only the Delulu team, and people we share a private link with, can see them.</p>
      </div>
    </main>
  );
}
