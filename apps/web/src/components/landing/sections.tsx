"use client";

import Link from "next/link";
import { Plus, X } from "lucide-react";
import {
  CheckDot,
  Chest,
  Coin,
  Flame,
  Lulu,
  Medal,
  Trophy,
  gameButtonClass,
} from "@/components/ds";
import { Wordmark } from "@/components/wordmark";
import { COMMUNITY_TELEGRAM_URL, X_HANDLE, X_URL } from "@/lib/support";
import { cn } from "@/lib/utils";
import { APP_HOME } from "@/components/main-nav-config";
import { useEffect, useState } from "react";
import { ngnWorthShowing, type EarnFacts } from "@/lib/earn/format";
import { ACTIVE_POT } from "@/lib/pool/tickets";
import { REFERRAL_PAUSE_COPY, isReferralPaused, referralRewardNow } from "@/lib/referral/campaign";

/* Copy and layout follow docs/redesign/screens/Main.dc.html. */

/** Live earn numbers for the landing page (no app providers here, so a plain fetch). */
function useLandingFacts(): EarnFacts | null {
  const [facts, setFacts] = useState<EarnFacts | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/earn/facts")
      .then((r) => (r.ok ? r.json() : null))
      .then((f) => alive && setFacts(f))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return facts;
}
/** Naira for a G$ amount — only when it's worth showing (tiny "≈ ₦13" figures read as nothing). */
const ngnOf = (facts: EarnFacts | null, g: number) => (facts ? ngnWorthShowing(g * facts.gdUsd * facts.ngnPerUsd) : null);

function SectionHead({ title, sub, center = true }: { title: React.ReactNode; sub?: string; center?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-2", center && "items-center text-center")}>
      <h2 className="reveal m-0 max-w-[16ch] text-[clamp(32px,4vw,48px)] font-bold leading-[1.05] tracking-[-0.02em]">{title}</h2>
      {sub && <p style={revealDelay(0.1)} className="reveal m-0 max-w-[520px] text-[17px] leading-snug text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full bg-well px-3 text-[13px] font-semibold", className)}>
      {children}
    </span>
  );
}

/** One column for the whole page, so every section starts on the same line as the hero. */
export const landingFrame = "mx-auto w-full max-w-[1100px] px-6";

/** Inline style that delays a .reveal entrance, for staggering lists. */
const revealDelay = (seconds: number) => ({ "--reveal-delay": `${seconds}s` }) as React.CSSProperties;

/* ---------------------------------------------------------------- header */
export function LandingHeader({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header data-reveal="down" className="reveal sticky top-0 z-30 bg-paper">
      <div className={cn(landingFrame, "flex items-center justify-between gap-4 py-3")}>
        <Link href="/" aria-label="Delulu" className="no-underline">
          <Wordmark size={26} />
        </Link>
        <nav aria-label="Primary" className="flex flex-wrap gap-7 text-[15px] font-bold max-sm:hidden">
          <a href="#ways" className="no-underline hover:text-ink">Ways to play</a>
          <a href="#faq" className="no-underline hover:text-ink">FAQ</a>
        </nav>
        <div className="flex items-center gap-3">
          <Link href={APP_HOME} className={gameButtonClass({ size: "sm" })}>
            {signedIn ? "Open app" : "Start now"}
          </Link>
        </div>
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------- hero (text side) */
export function HeroCopy() {
  return (
    <div className="flex min-w-0 flex-[1_1_500px] flex-col gap-5">
      <div className="flex animate-rise items-end gap-3">
        <Lulu size={72} mood="kept" wave className="h-16 w-16 shrink-0" />
        <div className="relative w-fit max-w-full rounded-2xl rounded-bl-md border border-line bg-white px-4 py-3">
          <p className="m-0 text-[15px] font-bold leading-snug">Play a card. One photo a day.</p>
          <span aria-hidden className="absolute -bottom-[5px] left-6 h-2.5 w-2.5 rotate-45 border-b border-r border-line bg-white" />
        </div>
      </div>
      <h1 className="m-0 animate-rise text-[clamp(40px,5vw,64px)] font-bold leading-[1.02] tracking-[-0.03em] [animation-delay:.1s]">
        Build habits you can&apos;t skip.
      </h1>
      <p className="m-0 max-w-[460px] animate-rise text-[18px] leading-snug text-muted-foreground [animation-delay:.2s]">
        Workout, reading, prayer. Prove it once a day. Finish the card and you get paid.
      </p>
      <div className="animate-rise [animation-delay:.3s]">
        <Link href={APP_HOME} className={gameButtonClass({ size: "lg" })}>
          Start now
        </Link>
      </div>
      <HeroChips />
    </div>
  );
}

/** The weekly pool: $100, and what that is in G$. Compact so it fits the hero and the sign-in page. */
export function WeeklyPotCard({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3", className)}>
      <Trophy size={44} className="shrink-0" />
      <div className="min-w-0">
        <p className="m-0 text-[28px] font-bold leading-none">
          ${ACTIVE_POT.weeklyUsd}
          <span className="ml-2 text-[14px] font-semibold text-muted-foreground">{ACTIVE_POT.weeklyG.toLocaleString("en-US")} G$</span>
        </p>
        <p className="m-0 mt-1 text-[13px] font-medium leading-snug text-muted-foreground">
          Split every week by everyone who plays all 7 days. New players are in just for showing up.
        </p>
      </div>
    </div>
  );
}

function HeroChips() {
  const chip = "inline-flex h-8 items-center gap-1.5 rounded-full bg-well px-3 text-[13px] font-semibold text-ink";
  return (
    <div className="flex animate-rise flex-wrap gap-2 [animation-delay:.35s]">
      <span className={chip}><Coin size={16} /> 10% back on every proof</span>
      <span className={chip}><Trophy size={16} /> Stake back when you finish</span>
    </div>
  );
}

/* ---------------------------------------------------------------- free money banner */
export function FreeMoneyBanner() {
  return (
    <section className={cn(landingFrame, "pb-12 sm:pb-16")}>
      <div data-reveal="pop" className="reveal flex flex-col gap-5 rounded-2xl border border-line bg-white px-5 py-6">
        <div className="flex flex-wrap items-center gap-5">
          <Chest size={64} />
          <div className="min-w-0 flex-[1_1_280px]">
            <div className="text-[22px] font-bold">No money? Start with free G$.</div>
            <div className="mt-1 text-[15px] leading-snug text-muted-foreground">
              Do a quick face check once, then claim free G$ every day from GoodDollar. Play it on a card, or keep it.
            </div>
          </div>
          <Link href="/sign-in" className={gameButtonClass({ variant: "ink" })}>
            Claim yours
          </Link>
        </div>
        <WeeklyPotCard className="border-0 border-t border-line bg-transparent px-0 pb-0 pt-5" />
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- problem */
export function ProblemSection() {
  const xRow = (t: string) => (
    <div className="flex items-center gap-3 text-muted-foreground">
      <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-[#ecece7] text-faint">
        <X className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
      {t}
    </div>
  );
  const okRow = (t: string) => (
    <div className="flex items-center gap-3 font-semibold">
      <CheckDot size={26} />
      {t}
    </div>
  );
  return (
    <section id="problem" className={cn(landingFrame, "flex flex-col gap-8 py-16 sm:py-24")}>
      <SectionHead title="Goals are free to quit." center={false} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
        <div data-reveal="left" className="reveal flex flex-col gap-4 rounded-2xl border border-line bg-well p-6">
          <div className="flex items-center gap-3">
            <Flame size={32} lit={false} />
            <span className="text-[18px] font-bold text-muted-foreground">Without stakes</span>
          </div>
          {xRow("Skip today, nobody notices")}
          {xRow("Nothing for showing up")}
          {xRow("Motivation fades fast")}
        </div>
        <div data-reveal="right" style={revealDelay(0.12)} className="reveal flex flex-col gap-4 rounded-2xl border border-[#1f9a5b] bg-white p-6">
          <div className="flex items-center gap-3">
            <Flame size={32} />
            <span className="text-[18px] font-bold">With Delulu</span>
          </div>
          {okRow("Play a Bingo card")}
          {okRow("One proof a day")}
          {okRow("Get paid for showing up")}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- how you earn */
export function TwoWaysSection() {
  const facts = useLandingFacts();
  const reward = referralRewardNow();
  const paused = isReferralPaused();
  const rewardNgn = ngnOf(facts, reward);
  const card = "reveal flex flex-col gap-2 rounded-2xl border border-line bg-white p-5";
  return (
    <section id="ways" className="border-y border-line bg-white">
      <div className={cn(landingFrame, "flex flex-col gap-8 py-16 sm:py-24")}>
        <SectionHead
          center={false}
          title={<>Play a card.<br />Get paid.</>}
          sub="Each Bingo is a card. Play it — one proof a day — and you get rewarded. Show up all 7 days and you share $100 that week, worth 1,000,000 G$."
        />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-6">
          <div data-reveal="right" style={revealDelay(0.08)} className={card}>
            <Coin size={44} />
            <span className="text-[40px] font-bold leading-none">10%</span>
            <span className="text-[18px] font-bold">Back on every card</span>
            <span className="text-[15px] leading-snug text-muted-foreground">A share lands on every proof you keep. Finish the card and the rest of the 10% lands with your stake.</span>
          </div>
          <div data-reveal="right" style={revealDelay(0.1)} className={card}>
            <Lulu size={48} mood="kept" />
            {paused ? (
              <>
                <span className="text-[18px] font-bold">Referrals continue Wednesday</span>
                <span className="text-[15px] leading-snug text-muted-foreground">{REFERRAL_PAUSE_COPY}</span>
              </>
            ) : (
              <>
                <span className="text-[18px] font-bold">Invite friends</span>
                <span className="text-[32px] font-bold leading-none">{reward.toLocaleString("en-US")} G$</span>
                <span className="text-[15px] leading-snug text-muted-foreground">
                  For each friend who verifies, stakes, and keeps a proof{rewardNgn ? ` (≈ ${rewardNgn})` : ""}.
                </span>
              </>
            )}
          </div>
          <div data-reveal="left" style={revealDelay(0.18)} className={card}>
            <Chest size={52} />
            <span className="text-[18px] font-bold">Turn G$ into naira</span>
            <span className="text-[15px] leading-snug text-muted-foreground">Cash out to a Nigerian bank with GoodCash. The rate moves with the market.</span>
          </div>
        </div>
        <div className="flex justify-center">
          <Link href={APP_HOME} className={gameButtonClass({ size: "lg" })}>
            Play now
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- features */
function Feature({ title, line, delay = 0, children }: { title: string; line: string; delay?: number; children: React.ReactNode }) {
  return (
    <div style={revealDelay(delay)} className="reveal flex items-start gap-4 rounded-2xl border border-line bg-white p-4">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-well">{children}</span>
      <div className="min-w-0">
        <h3 className="m-0 text-[17px] font-bold">{title}</h3>
        <p className="m-0 mt-1 text-[14px] leading-snug text-muted-foreground">{line}</p>
      </div>
    </div>
  );
}

export function FeaturesSection() {
  return (
    <section id="game" className={cn(landingFrame, "flex flex-col gap-8 py-16 sm:py-24")}>
      <SectionHead title="Every kept day counts." center={false} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Feature title="Leaderboards" line="Show up all 7 days and you share $100 that week, worth 1,000,000 G$.">
          <Trophy size={28} />
        </Feature>
        <Feature title="Badges" delay={0.06} line="Streaks and milestones turn into badges you can keep.">
          <Medal label="7D" bg="#e1f5ea" edge="#1f9a5b" size={36} className="text-[11px]" />
        </Feature>
        <Feature title="Share cards" delay={0.12} line="Show the week you kept, on any app.">
          <Flame size={28} />
        </Feature>
        <Feature title="Free daily G$" delay={0.18} line="After one face check, claim free G$ every day.">
          <Chest size={32} />
        </Feature>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- stories */
/**
 * Real member quotes go here. The section stays hidden until this has
 * entries, so placeholder quotes never ship.
 */
const TESTIMONIALS: { name: string; tag: string; streak: number; quote: string; initial: string; bg: string }[] = [];

export function StoriesSection() {
  if (TESTIMONIALS.length === 0) return null;
  return (
    <section id="stories" className="border-y-2 border-line bg-paper">
      <div className={cn(landingFrame, "flex flex-col gap-8 py-16 sm:py-24")}>
        <SectionHead title="Proof, not promises." center={false} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-6">
          {TESTIMONIALS.map((t, i) => (
            <figure key={t.name} style={revealDelay(i * 0.1)} className="reveal m-0 flex flex-col gap-[18px] rounded-3xl border-2 border-line bg-white p-6 shadow-[0_6px_0_#e6e6e0]">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full font-bold" style={{ background: t.bg }}>{t.initial}</span>
                <div className="flex-1">
                  <div className="font-bold">{t.name}</div>
                  <div className="label-mono mt-0.5 text-[10px] text-muted-foreground">{t.tag}</div>
                </div>
                <Pill className="h-8 text-[13px]">
                  <Flame size={16} />
                  {t.streak}
                </Pill>
              </div>
              <blockquote className="m-0 text-[19px] font-medium leading-[1.45]">“{t.quote}”</blockquote>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- FAQ */
const FAQS: [string, string][] = [
  ["Do I need money to start?", "Claim free G$ every day from GoodDollar after one face check, then play it on a Bingo card."],
  ["How much can I earn?", "Play a card and you get 10% of your stake back: a share on every proof, the rest when you finish, plus your stake. Show up all 7 days and you also share $100 that week, worth 1,000,000 G$."],
  ["What happens if I miss a day?", "The card ends and that stake goes to the community pool. You keep everything you've earned so far, and you can start another Bingo."],
  ["How are proofs checked?", "AI checks your proof in seconds. Each day runs midnight to midnight, so you have the whole day to submit it."],
  ["Can I turn it into naira?", "Yes. Cash out G$ to a Nigerian bank with GoodCash. The rate moves with the market."],
  ["Why the face check?", "It proves you're one real person, so rewards stay fair. It also unlocks free daily money and rewards."],
];

export function FaqSection() {
  const invite = isReferralPaused()
    ? ` ${REFERRAL_PAUSE_COPY}`
    : ` Invite friends for ${referralRewardNow().toLocaleString("en-US")} G$ each.`;
  return (
    <section id="faq" className="border-y border-line bg-white">
      <div className={cn(landingFrame, "flex flex-col gap-8 py-16 sm:py-24")}>
        <div className="flex items-center gap-3">
          <Lulu size={56} />
          <h2 className="reveal m-0 text-[clamp(32px,4vw,44px)] font-bold tracking-[-0.02em]">Questions?</h2>
        </div>
        <div className="flex flex-col gap-2">
          {FAQS.map(([q, a], i) => (
            <details key={q} style={revealDelay(i * 0.06)} className="faq reveal group overflow-hidden rounded-2xl border border-line bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-[16px] font-bold [&::-webkit-details-marker]:hidden">
                {q}
                <Plus className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-45" strokeWidth={2.6} />
              </summary>
              <p className="m-0 px-4 pb-4 text-[15px] leading-relaxed text-muted-foreground">{q === "How much can I earn?" ? `${a}${invite}` : a}</p>
            </details>
          ))}
        </div>
        <p className="m-0 text-[15px] font-medium text-muted-foreground">
          Still unsure what the app is?{" "}
          <Link href="/how-it-works" className="font-bold text-ink no-underline hover:underline">
            Read how Delulu works
          </Link>
        </p>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- final CTA */
export function FinalCta() {
  return (
    <section className={cn(landingFrame, "py-16 sm:py-24")}>
      <div data-reveal="pop" className="reveal flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-yellow px-6 py-8 sm:px-10">
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3">
          <h2 className="m-0 text-[clamp(32px,4vw,44px)] font-bold leading-[1.05] tracking-[-0.02em]">
            Pick a card. Play it.
          </h2>
          <p className="m-0 text-[16px] font-medium leading-snug text-[#5c4a0a]">
            One proof a day. 10% back on the card, and a share of $100 (1,000,000 G$) when you show up all week.
          </p>
          <div>
            <Link href={APP_HOME} className={gameButtonClass({ variant: "ink", size: "lg" })}>
              Play now
            </Link>
          </div>
        </div>
        <Lulu size={120} mood="kept" wave />
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- footer */
export function LandingFooter() {
  return (
    <footer className="reveal">
      <div className={cn(landingFrame, "flex flex-wrap justify-between gap-10 pt-10")}>
        <p className="m-0 text-[13px] font-medium text-muted-foreground">Play a card · Get paid · Built on Celo</p>
        <div className="flex flex-wrap gap-14">
          <div className="flex flex-col gap-3">
            <span className="text-[12px] font-semibold text-muted-foreground">Product</span>
            <Link href="/how-it-works" className="no-underline">How it works</Link>
            <Link href="/explore" className="no-underline">Challenges</Link>
            <Link href="/profile/flex" className="no-underline">Share cards</Link>
          </div>
          <div className="flex flex-col gap-3">
            <span className="text-[12px] font-semibold text-muted-foreground">Company</span>
            <Link href="/terms" className="no-underline">Terms</Link>
          </div>
          <div className="flex flex-col gap-3">
            <span className="text-[12px] font-semibold text-muted-foreground">Follow</span>
            <a href={X_URL} target="_blank" rel="noreferrer" className="no-underline">X · {X_HANDLE}</a>
            <a href={COMMUNITY_TELEGRAM_URL} target="_blank" rel="noreferrer" className="no-underline">Join on Telegram</a>
          </div>
        </div>
      </div>
      <div className={cn(landingFrame, "flex flex-wrap items-center justify-between gap-4 pb-8 pt-14")}>
        <Wordmark size={34} />
        <span className="text-[13px] font-medium text-muted-foreground">Keep your word</span>
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-line px-6 py-4 text-[12px] font-medium text-muted-foreground">
        <span>© 2026 Delulu</span>
        <span>Built on Celo</span>
      </div>
    </footer>
  );
}
