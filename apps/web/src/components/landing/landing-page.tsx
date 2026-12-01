"use client";

import { useEffect, useRef, useState } from "react";
import { hasStoredAuthSession } from "@/lib/auth-session-hint";
import { LandingBingoShowcase } from "@/components/landing/try-it-phone";
import { useReveal } from "@/components/landing/use-reveal";
import {
  FaqSection,
  FeaturesSection,
  FinalCta,
  FreeMoneyBanner,
  HeroCopy,
  LandingFooter,
  LandingHeader,
  ProblemSection,
  StoriesSection,
  TwoWaysSection,
  landingFrame,
} from "@/components/landing/sections";

/**
 * Public marketing landing page (`/`). Signed-in visitors can browse it too;
 * the header's "Open app" link takes them straight into the app.
 * Design reference: docs/redesign/screens/Main.dc.html
 */
export function LandingPage() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  useReveal(scrollerRef);

  // The landing page runs without the wallet providers (see
  // AuthLoadOrchestrator), so "signed in" comes from the stored-session hint.
  // Read after mount: it lives in localStorage, unavailable in the server render.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    setSignedIn(hasStoredAuthSession());
  }, []);

  return (
    // html/body don't scroll in this app (PWA shell), so the page owns its scroller.
    <div ref={scrollerRef} className="h-[100dvh] overflow-y-auto overflow-x-hidden bg-paper font-body text-ink scroll-smooth">
      <LandingHeader signedIn={signedIn} />
      <section id="top" className={`${landingFrame} flex flex-wrap items-center gap-10 pb-8 pt-8 sm:pb-16 sm:pt-12`}>
        <HeroCopy />
        <LandingBingoShowcase />
      </section>
      <FreeMoneyBanner />
      <ProblemSection />
      <TwoWaysSection />
      <FeaturesSection />
      <StoriesSection />
      <FaqSection />
      <FinalCta />
      <LandingFooter />
    </div>
  );
}
