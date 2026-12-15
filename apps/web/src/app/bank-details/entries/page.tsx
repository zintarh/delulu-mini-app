import type { Metadata } from "next";
import Link from "next/link";
import { EntriesList } from "./list";

export const metadata: Metadata = {
  title: "Who's on the list · Delulu",
  description: "Everyone who has added their bank details.",
};

export default function EntriesPage() {
  return (
    <main className="min-h-dvh bg-[#f6c324] px-4 py-8 font-body text-[#161615] sm:py-12">
      <div className="mx-auto max-w-4xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/brand/lulu.svg" alt="" className="h-11 w-11 rounded-2xl border-[3px] border-[#161615] bg-white" />
            <span className="font-display text-2xl font-black tracking-tight">delulu</span>
          </div>
          <Link href="/bank-details" className="rounded-2xl border-[3px] border-[#161615] bg-white px-4 py-2 font-black shadow-[0_4px_0_#161615]">
            + Add yours
          </Link>
        </div>
        <section className="rounded-[28px] border-[3px] border-[#161615] bg-white p-5 shadow-[0_6px_0_#161615] sm:p-7">
          <h1 className="font-display text-3xl font-black leading-tight tracking-tight">Who&apos;s on the list</h1>
          <p className="mt-1.5 mb-5 font-bold text-[#5c5c56]">Account numbers show the last 4 digits only.</p>
          <EntriesList />
        </section>
      </div>
    </main>
  );
}
