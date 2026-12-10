/**
 * Delulu's own mission stickers — same hand as Lulu, Flame and Trophy:
 * chunky ink outlines, our palette, and a little face on the friendly ones.
 * Picked from the mission's words, so admin-made missions get one too.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const INK = "#161615";
const Y = "#F6C324";
const Y2 = "#FBD65A";
const G = "#2DB36F";
const G2 = "#8ED9AF";
const P = "#EC5B8D";
const P2 = "#F7B3CC";
const V = "#8B5CF6";
const V2 = "#C9B5FB";
const O = "#F28B30";
const O2 = "#F8C08C";
const W = "#FFFFFF";
/** The sticker colours: Delulu's by default, a card's own on themed cards (lib/bingo/theme.ts). */
export type StickerPalette = { Y: string; Y2: string; G: string; G2: string; P: string; P2: string; V: string; V2: string; O: string; O2: string };
export const DEFAULT_STICKER_PALETTE: StickerPalette = { Y, Y2, G, G2, P, P2, V, V2, O, O2 };

const s = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** Two dot eyes and a smile — Lulu's face, shrunk. */
function Face({ x, y, k = 1, blush = false }: { x: number; y: number; k?: number; blush?: boolean }) {
  return (
    <g>
      <circle cx={x - 5 * k} cy={y} r={2 * k} fill={INK} />
      <circle cx={x + 5 * k} cy={y} r={2 * k} fill={INK} />
      <path d={`M${x - 3.5 * k} ${y + 4 * k}q${3.5 * k} ${3 * k} ${7 * k} 0`} fill="none" stroke={INK} strokeWidth={2.4 * k} strokeLinecap="round" />
      {blush ? (
        <>
          <circle cx={x - 9 * k} cy={y + 4 * k} r={2.2 * k} fill={P} opacity={0.45} />
          <circle cx={x + 9 * k} cy={y + 4 * k} r={2.2 * k} fill={P} opacity={0.45} />
        </>
      ) : null}
    </g>
  );
}

const ART: Record<string, (c: StickerPalette) => ReactNode> = {
  selfie: (c) => (
    <>
      <rect x="18" y="6" width="28" height="52" rx="7" fill={c.V2} {...s} />
      <rect x="22" y="13" width="20" height="34" rx="3" fill={W} {...s} />
      <Face x={32} y={27} k={0.85} blush />
      <circle cx="32" cy="52" r="2" fill={INK} />
      <path d="M50 12l3-3M53 18h4M50 24l3 3" {...s} fill="none" />
    </>
  ),
  food: (c) => (
    <>
      <path d="M24 14c-2 3 2 5 0 8M32 10c-2 3 2 5 0 8M40 14c-2 3 2 5 0 8" fill="none" {...s} stroke="#9A9A93" />
      <path d="M8 30h48a24 22 0 0 1-48 0z" fill={c.O} {...s} />
      <path d="M14 30h36" {...s} />
      <Face x={32} y={40} blush />
    </>
  ),
  snack: (c) => (
    <>
      <circle cx="32" cy="33" r="23" fill="#E8B26A" {...s} />
      <circle cx="21" cy="24" r="3" fill="#7A4A1E" />
      <circle cx="44" cy="22" r="2.6" fill="#7A4A1E" />
      <circle cx="46" cy="42" r="3" fill="#7A4A1E" />
      <circle cx="19" cy="43" r="2.4" fill="#7A4A1E" />
      <Face x={32} y={32} />
    </>
  ),
  drink: (c) => (
    <>
      <path d="M38 4l-4 16" {...s} stroke={INK} />
      <path d="M38 4l-4 16" stroke={c.Y} strokeWidth="2" strokeLinecap="round" />
      <path d="M16 20h32l-4 36H20z" fill={c.P2} {...s} />
      <path d="M17.5 30h29" {...s} />
      <Face x={32} y={41} blush />
    </>
  ),
  sky: (c) => (
    <>
      <circle cx="42" cy="20" r="11" fill={c.Y} {...s} />
      <path d="M42 3v3M57 20h3M53 9l2-2" {...s} fill="none" />
      <path d="M14 50a10 10 0 0 1 2-19.8 13 13 0 0 1 25-1.2A9.5 9.5 0 0 1 50 50z" fill={W} {...s} />
      <Face x={30} y={40} k={0.9} />
    </>
  ),
  outfit: (c) => (
    <>
      <path d="M22 8l-14 9 6 11 6-3v31h24V25l6 3 6-11-14-9c-1 5-5 8-10 8s-9-3-10-8z" fill={c.V} {...s} />
      <path d="M26 36h12" stroke={W} strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="44" r="2.4" fill={W} />
    </>
  ),
  shoes: (c) => (
    <>
      <path d="M8 44V24c4 0 8 2 10 6l6-2c4 8 14 10 24 10 6 0 9 3 9 6v4H8z" fill={c.G} {...s} />
      <path d="M8 48h49v6H8z" fill={W} {...s} />
      <path d="M24 32l4 6M30 30l4 6" stroke={W} strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  beautiful: (c) => (
    <>
      {[0, 72, 144, 216, 288].map((r) => (
        <ellipse key={r} cx="32" cy="16" rx="9" ry="12" fill={c.P2} {...s} transform={`rotate(${r} 32 32)`} />
      ))}
      <circle cx="32" cy="32" r="11" fill={c.Y} {...s} />
      <Face x={32} y={31} k={0.7} />
    </>
  ),
  smile: (c) => (
    <>
      <circle cx="32" cy="32" r="24" fill={c.Y} {...s} />
      <path d="M21 25q3-4 6 0M37 25q3-4 6 0" fill="none" {...s} />
      <path d="M19 35h26a13 13 0 0 1-26 0z" fill={W} {...s} />
      <circle cx="16" cy="36" r="3" fill={c.P} opacity="0.45" />
      <circle cx="48" cy="36" r="3" fill={c.P} opacity="0.45" />
    </>
  ),
  home: (c) => (
    <>
      <path d="M12 30L32 10l20 20" fill="none" {...s} />
      <path d="M16 28v28h32V28L32 13z" fill={c.Y2} {...s} />
      <path d="M8 31L32 7l24 24" fill="none" stroke={c.O} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M32 50s-8-5-8-10a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 5-8 10-8 10z" fill={c.P} {...s} strokeWidth={2.4} />
    </>
  ),
  new: (c) => (
    <>
      <path d="M28 6c2 12 6 16 18 18-12 2-16 6-18 18-2-12-6-16-18-18 12-2 16-6 18-18z" fill={c.Y} {...s} />
      <path d="M48 38c1 6 3 8 9 9-6 1-8 3-9 9-1-6-3-8-9-9 6-1 8-3 9-9z" fill={c.P2} {...s} strokeWidth={2.4} />
      <circle cx="12" cy="50" r="3" fill={c.V} />
    </>
  ),
  discover: (c) => (
    <>
      <circle cx="27" cy="27" r="17" fill="#DDF3FF" {...s} />
      <path d="M40 40l14 14" stroke={INK} strokeWidth="7" strokeLinecap="round" />
      <path d="M40 40l14 14" stroke={c.V} strokeWidth="3" strokeLinecap="round" />
      <Face x={27} y={26} k={0.85} />
    </>
  ),
  adventure: (c) => (
    <>
      <path d="M32 58S14 38 14 25a18 18 0 0 1 36 0c0 13-18 33-18 33z" fill={c.P} {...s} />
      <circle cx="32" cy="25" r="7" fill={W} {...s} />
    </>
  ),
  love: (c) => (
    <>
      <path d="M32 54S8 40 8 23a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 17-24 31-24 31z" fill={c.P} {...s} />
      <Face x={32} y={28} blush />
    </>
  ),
  friend: (c) => (
    <>
      <path d="M6 54a14 16 0 0 1 28 0z" fill={c.G} {...s} />
      <circle cx="20" cy="26" r="11" fill={c.G2} {...s} />
      <path d="M30 54a14 16 0 0 1 28 0z" fill={c.Y} {...s} />
      <circle cx="44" cy="24" r="11" fill={c.Y2} {...s} />
      <Face x={20} y={25} k={0.55} />
      <Face x={44} y={23} k={0.55} />
    </>
  ),
  colourful: (c) => (
    <>
      <path d="M6 48a26 26 0 0 1 52 0" fill="none" stroke={INK} strokeWidth="13" strokeLinecap="round" />
      <path d="M6 48a26 26 0 0 1 52 0" fill="none" stroke={c.P} strokeWidth="7" strokeLinecap="round" />
      <path d="M15 48a17 17 0 0 1 34 0" fill="none" stroke={c.Y} strokeWidth="7" strokeLinecap="round" />
      <path d="M23 48a9 9 0 0 1 18 0" fill="none" stroke={c.G} strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  green: (c) => (
    <>
      <path d="M12 52C10 28 26 10 54 10c0 28-16 44-42 42z" fill={c.G} {...s} />
      <path d="M12 52L36 28" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <Face x={36} y={24} k={0.65} />
    </>
  ),
  view: (c) => (
    <>
      <rect x="10" y="8" width="44" height="48" rx="5" fill="#DDF3FF" {...s} />
      <circle cx="40" cy="22" r="5" fill={c.Y} />
      <path d="M12 46l12-12 9 9 7-6 12 12" fill={c.G2} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M32 8v48M10 32h44" {...s} />
    </>
  ),
  work: (c) => (
    <>
      <rect x="12" y="12" width="40" height="28" rx="4" fill={c.V2} {...s} />
      <path d="M6 46h52l-4 8H10z" fill={W} {...s} />
      <Face x={32} y={24} k={0.75} />
    </>
  ),
  old: (c) => (
    <>
      <path d="M22 18L40 6" {...s} />
      <rect x="8" y="18" width="48" height="36" rx="7" fill={c.O2} {...s} />
      <circle cx="22" cy="36" r="9" fill={c.O} {...s} />
      <path d="M38 30h11M38 37h11M38 44h7" {...s} />
    </>
  ),
  week: (c) => (
    <>
      <rect x="9" y="12" width="46" height="44" rx="6" fill={W} {...s} />
      <path d="M9 24h46" {...s} />
      <path d="M11 13h42v11H11z" fill={c.P} />
      <path d="M9 24h46M21 8v8M43 8v8" {...s} fill="none" />
      <path d="M24 40l6 6 11-12" fill="none" stroke={c.G} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  book: (c) => (
    <>
      <path d="M32 16c-6-5-15-6-24-4v38c9-2 18-1 24 4 6-5 15-6 24-4V12c-9-2-18-1-24 4z" fill={c.Y2} {...s} />
      <path d="M32 16v38" {...s} />
      <path d="M14 22c4-1 9 0 12 1M14 30c4-1 9 0 12 1M38 23c3-1 8-2 12-1M38 31c3-1 8-2 12-1" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  move: (c) => (
    <>
      <circle cx="38" cy="11" r="6" fill={c.Y} {...s} />
      <path d="M36 20l-8 14 8 6-4 14M28 34l-10 4M36 24l10 8" fill="none" {...s} strokeWidth={4} />
      <path d="M8 48h10M10 42h8" stroke={c.G} strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  pray: (c) => (
    <>
      {/* Glow */}
      <path d="M32 4v5M14 12l3 3M50 12l-3 3M8 28h4M56 28h-4" fill="none" stroke={c.Y} strokeWidth="3" strokeLinecap="round" />
      {/* Two hands, palms together */}
      <path d="M32 16c-5 5-9 14-9 22v9l9 5z" fill={c.O2} {...s} />
      <path d="M32 16c5 5 9 14 9 22v9l-9 5z" fill={c.O2} {...s} />
      <path d="M32 16v36" {...s} />
      {/* Sleeves */}
      <path d="M20 46l12 7v7H18v-9z" fill={c.V} {...s} />
      <path d="M44 46l-12 7v7h14v-9z" fill={c.V} {...s} />
    </>
  ),
  camera: (c) => (
    <>
      <path d="M8 22a5 5 0 0 1 5-5h8l4-6h14l4 6h8a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5z" fill={c.Y} {...s} />
      <circle cx="32" cy="35" r="11" fill={W} {...s} />
      <circle cx="32" cy="35" r="4.5" fill={INK} />
      <circle cx="48" cy="25" r="2.4" fill={INK} />
    </>
  ),
  // ── 10 Dec 2026: stickers for the December, career, food, money and skill cards ──
  party: (c) => (
    <>
      <path d="M12 56L24 18l22 22z" fill={c.Y} {...s} />
      <path d="M17 42l9 9M20 32l15 15" {...s} fill="none" />
      <path d="M38 10l2 5M50 14l-4 3M54 26l-5 0M44 24l3-3" {...s} fill="none" />
      <circle cx="52" cy="40" r="3" fill={c.P} {...s} />
      <circle cx="34" cy="8" r="2.5" fill={c.V} {...s} />
      <rect x="44" y="48" width="6" height="6" rx="1" fill={c.G} {...s} transform="rotate(20 47 51)" />
    </>
  ),
  gift: (c) => (
    <>
      <rect x="10" y="26" width="44" height="30" rx="3" fill={c.P} {...s} />
      <rect x="7" y="18" width="50" height="10" rx="3" fill={c.P2} {...s} />
      <path d="M32 18v38" {...s} stroke={INK} />
      <rect x="28" y="18" width="8" height="38" fill={c.Y} {...s} />
      <path d="M32 18c-6-10-16-8-12-1 2 3 8 2 12 1zM32 18c6-10 16-8 12-1-2 3-8 2-12 1z" fill={c.Y} {...s} />
    </>
  ),
  tree: (c) => (
    <>
      <path d="M32 6L16 28h8L12 44h10L10 56h44L42 44h10L40 28h8z" fill={c.G} {...s} />
      <rect x="28" y="56" width="8" height="6" fill="#8B5A2B" {...s} />
      <path d="M32 2l2 4h4l-3 3 1 4-4-2-4 2 1-4-3-3h4z" fill={c.Y} {...s} />
      <circle cx="26" cy="36" r="2.6" fill={c.P} {...s} />
      <circle cx="38" cy="46" r="2.6" fill={c.Y} {...s} />
      <circle cx="30" cy="50" r="2.6" fill={c.P} {...s} />
    </>
  ),
  church: (c) => (
    <>
      <path d="M32 4v10M27 9h10" {...s} fill="none" />
      <path d="M20 28l12-14 12 14v30H20z" fill={c.Y2} {...s} />
      <path d="M8 36l12-8v30H8zM56 36l-12-8v30h12z" fill={c.O2} {...s} />
      <path d="M27 58V46a5 5 0 0 1 10 0v12" fill={c.O} {...s} />
      <circle cx="32" cy="32" r="4" fill={W} {...s} />
    </>
  ),
  music: (c) => (
    <>
      <path d="M24 46V14l26-6v32" fill="none" {...s} />
      <path d="M24 20l26-6" {...s} />
      <ellipse cx="17" cy="47" rx="8" ry="6.5" fill={c.V} {...s} />
      <ellipse cx="43" cy="41" rx="8" ry="6.5" fill={c.V} {...s} />
      <path d="M8 12l3 3M6 24h4" {...s} fill="none" stroke={c.Y} />
    </>
  ),
  doc: (c) => (
    <>
      <path d="M14 6h26l12 12v40H14z" fill={W} {...s} />
      <path d="M40 6v12h12" fill={c.Y2} {...s} />
      <circle cx="25" cy="20" r="5" fill={c.V2} {...s} />
      <path d="M21 34h22M21 41h22M21 48h14" {...s} fill="none" />
      <circle cx="48" cy="50" r="9" fill={c.G} {...s} />
      <path d="M44 50l3 3 5-6" fill="none" {...s} stroke={W} />
    </>
  ),
  chat: (c) => (
    <>
      <path d="M6 12h32a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H20l-8 7v-7H6a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill={c.V2} {...s} />
      <path d="M26 30h30a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-4v7l-8-7H26a4 4 0 0 1-4-4V34a4 4 0 0 1 4-4z" fill={c.Y} {...s} />
      <Face x={41} y={39} k={0.75} />
      <path d="M11 22h22M11 28h14" {...s} fill="none" />
    </>
  ),
  coin: (c) => (
    <>
      <ellipse cx="26" cy="50" rx="18" ry="6" fill={c.O} {...s} />
      <path d="M8 44v6M44 44v6" {...s} />
      <ellipse cx="26" cy="44" rx="18" ry="6" fill={c.Y} {...s} />
      <circle cx="42" cy="24" r="16" fill={c.Y} {...s} />
      <circle cx="42" cy="24" r="10" fill={c.Y2} {...s} />
      <path d="M42 17v14M38 20h6a3 3 0 0 1 0 6h-6" fill="none" {...s} />
    </>
  ),
  pot: (c) => (
    <>
      <path d="M22 14c-2 3 2 5 0 8M32 10c-2 3 2 5 0 8M42 14c-2 3 2 5 0 8" fill="none" {...s} stroke="#9A9A93" />
      <path d="M4 30h8M52 30h8" {...s} />
      <path d="M12 28h40v18a10 10 0 0 1-10 10H22a10 10 0 0 1-10-10z" fill={c.O} {...s} />
      <rect x="10" y="24" width="44" height="6" rx="3" fill={c.O2} {...s} />
      <Face x={32} y={41} blush />
    </>
  ),
  sparkle: (c) => (
    <>
      <path d="M28 6l5 15 15 5-15 5-5 15-5-15-15-5 15-5z" fill={c.P} {...s} />
      <path d="M48 36l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill={c.Y} {...s} />
      <path d="M12 44l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill={c.V2} {...s} />
    </>
  ),
  bag: (c) => (
    <>
      <path d="M22 22v-6a10 10 0 0 1 20 0v6" fill="none" {...s} />
      <path d="M10 22h44l-4 36H14z" fill={c.V} {...s} />
      <Face x={32} y={38} blush />
      <circle cx="22" cy="28" r="2.4" fill={W} {...s} />
      <circle cx="42" cy="28" r="2.4" fill={W} {...s} />
    </>
  ),
  bulb: (c) => (
    <>
      <path d="M32 4v4M12 12l3 3M52 12l-3 3M4 30h4M60 30h-4" fill="none" {...s} stroke={c.Y} />
      <path d="M32 10a18 18 0 0 0-10 33v5h20v-5a18 18 0 0 0-10-33z" fill={c.Y} {...s} />
      <rect x="23" y="48" width="18" height="8" rx="3" fill={c.V2} {...s} />
      <path d="M27 60h10" {...s} />
      <Face x={32} y={28} k={0.9} />
    </>
  ),
  mountain: (c) => (
    <>
      <circle cx="48" cy="14" r="6" fill={c.Y} {...s} />
      <path d="M2 56l20-34 12 18 8-10 20 26z" fill={c.G} {...s} />
      <path d="M22 22l-6 10 4-2 2 3 3-3 3 2z" fill={W} {...s} />
      <path d="M26 56c2-6 8-8 6-14" fill="none" {...s} strokeDasharray="3 4" stroke={W} />
    </>
  ),
};


const MATCH: [RegExp, keyof typeof ART][] = [
  [/pray|prayer/i, "pray"],
  // December, career, money, cooking, glow-up and skill cards (10 Dec 2026). Before the general words below.
  [/christmas tree|decorat/i, "tree"],
  [/gift|present/i, "gift"],
  [/church|service|mass\b/i, "church"],
  [/party|owambe|celebrat|moment/i, "party"],
  [/carol|song|music|movie|concert/i, "music"],
  [/interview/i, "chat"],
  [/\bcv\b|resume|cover letter|appl(y|ied|ication)|linkedin|profile/i, "doc"],
  [/saving|money|budget|no-spend|spend|sale|customer|price/i, "coin"],
  [/fruit|vegetable|veg\b|salad|healthy/i, "food"],
  [/ingredient|cook|dish|plate|recipe|kitchen/i, "pot"],
  [/skincare|hair|glow|makeup|nails/i, "sparkle"],
  [/sell|order|hustle|promot|shop|business/i, "bag"],
  [/skill|lesson|learn|notes|practis|course/i, "bulb"],
  [/trail|path|hike|hiking|mountain|hill/i, "mountain"],
  [/people|family/i, "friend"],
  [/clean/i, "home"],
  [/\bfix/i, "work"],
  [/drink|coffee|\btea\b|juice|water|hydrat/i, "drink"],
  [/selfie/i, "selfie"],
  [/snack|cookie/i, "snack"],
  [/\b(ate|eat|food|meal|lunch|dinner|breakfast)\b/i, "food"],
  [/drink|coffee|\btea\b|juice|water|hydrat/i, "drink"],
  [/stretch|squat|plank|push.?up|exercise|\btrain/i, "move"],
  [/journal|grateful|gratitude|write|wrote|plan for/i, "work"],
  [/sky|cloud|sunset|sunrise/i, "sky"],
  [/shoe|sneaker/i, "shoes"],
  [/outfit|wear|dress/i, "outfit"],
  [/beautiful|pretty|flower/i, "beautiful"],
  [/happy place|favourite place|favorite place/i, "home"],
  [/smile|laugh|makes you happy/i, "smile"],
  [/new|tried/i, "new"],
  [/discover|interesting|curious/i, "discover"],
  [/adventure|went|trip|somewhere/i, "adventure"],
  [/friend/i, "friend"],
  [/love/i, "love"],
  [/colou?rful|rainbow/i, "colourful"],
  [/green|plant|tree|nature/i, "green"],
  [/view|window/i, "view"],
  [/\bwork(?!out)|study|desk/i, "work"],
  [/old/i, "old"],
  [/week/i, "week"],
  [/book|read/i, "book"],
  [/walk|run|steps|gym|workout/i, "move"],
];

export type StickerKey = keyof typeof ART;

/** The sticker for a mission: from its words, else the card's own (themed cards), else a camera. */
export function missionStickerKey(title: string, fallback?: StickerKey): StickerKey {
  for (const [re, key] of MATCH) if (re.test(title)) return key;
  return fallback ?? "camera";
}

export function MissionSticker({
  title,
  size = 40,
  muted = false,
  className,
  palette,
  fallback,
}: {
  title: string;
  /** A themed card's colours (lib/bingo/theme.ts). */
  palette?: Partial<StickerPalette>;
  /** A themed card's sticker for missions with no word match. */
  fallback?: StickerKey;
  size?: number;
  /** Missed squares: faded and grey. */
  muted?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden
      className={cn("shrink-0", muted && "opacity-30 grayscale", className)}
    >
      {ART[missionStickerKey(title, fallback)]({ ...DEFAULT_STICKER_PALETTE, ...palette })}
    </svg>
  );
}
