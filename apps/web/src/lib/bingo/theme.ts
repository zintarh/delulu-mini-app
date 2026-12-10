/**
 * Each Bingo card carries the colours of what it's about (10 Dec 2026):
 * Detty December is gold, magenta and black; Christmas is red, green and
 * gold; Job Hunt is navy. The theme tints the squares, recolours the
 * stickers, and colours the card's badge and spare squares.
 *
 * Picked by slug first, then by words in the slug/title, so a card an admin
 * makes later ("Gym Week", "Bible in December") still gets the right look.
 * No match → Delulu's own yellow look (null).
 */
import type { StickerKey, StickerPalette } from "@/components/bingo/mission-stickers";

export type BingoTheme = {
  key: string;
  /** Empty-square backgrounds, cycled across the card; ink is for text on them. */
  tints: { bg: string; ink: string }[];
  /** Sticker colours on this card. */
  sticker: Partial<StickerPalette>;
  /** The BINGO badge on list cards. */
  badge: { bg: string; text: string };
  /** The two spare squares on a 7-day card (3×3 with 7 missions). */
  fill: [string, string];
  /** Sticker for missions whose words match nothing. */
  fallback?: StickerKey;
  /**
   * Replaces Delulu's yellow on this card's page (buttons, badges, pale fills,
   * sheets). `main` is bright enough for black text on it.
   */
  ui?: { main: string; edge: string; soft: string; line: string };
};

const THEMES: Record<string, BingoTheme> = {
  detty: {
    key: "detty",
    tints: [
      { bg: "#FFF1C2", ink: "#7A5A00" },
      { bg: "#FCDDEE", ink: "#A3145F" },
      { bg: "#EADFFF", ink: "#5B21B6" },
    ],
    sticker: { Y: "#F5B700", Y2: "#FFD54A", P: "#E11D74", P2: "#F9A8D4", V: "#7C3AED", V2: "#C4B5FD", O: "#F5B700", O2: "#FFE08A", G: "#E11D74", G2: "#F9A8D4" },
    badge: { bg: "#F5B700", text: "#161615" },
    fill: ["#F5B700", "#161615"],
    ui: { main: "#F5B700", edge: "#B38600", soft: "#FFF1C2", line: "#E0A800" },
    fallback: "party",
  },
  christmas: {
    key: "christmas",
    tints: [
      { bg: "#FDE0E0", ink: "#A11D1D" },
      { bg: "#DDF2E3", ink: "#1B6B33" },
      { bg: "#FFF3C4", ink: "#7A5A00" },
    ],
    sticker: { Y: "#F2B705", Y2: "#FFD866", G: "#1B7F3B", G2: "#7BC68F", P: "#D62828", P2: "#F4A3A3", V: "#D62828", V2: "#F4A3A3", O: "#D62828", O2: "#F7B2A6" },
    badge: { bg: "#D62828", text: "#FFFFFF" },
    fill: ["#D62828", "#1B7F3B"],
    ui: { main: "#FF6B6B", edge: "#B21E1E", soft: "#FDE0E0", line: "#E04848" },
    fallback: "tree",
  },
  job: {
    key: "job",
    tints: [
      { bg: "#DFE9FF", ink: "#1E40AF" },
      { bg: "#EDF1F7", ink: "#334155" },
      { bg: "#E2F4FF", ink: "#0369A1" },
    ],
    sticker: { Y: "#3B82F6", Y2: "#BFDBFE", G: "#0EA5E9", G2: "#7DD3FC", P: "#1E3A8A", P2: "#A5B4FC", V: "#1D4ED8", V2: "#BFDBFE", O: "#F59E0B", O2: "#FCD34D" },
    badge: { bg: "#1D4ED8", text: "#FFFFFF" },
    fill: ["#1D4ED8", "#0B1B3F"],
    ui: { main: "#7FB2FF", edge: "#1D4ED8", soft: "#DFE9FF", line: "#5A92F0" },
    fallback: "doc",
  },
  eatClean: {
    key: "eat-clean",
    tints: [
      { bg: "#E1F6E6", ink: "#157041" },
      { bg: "#EFF8D6", ink: "#4D7C0F" },
      { bg: "#FFF5D1", ink: "#7A5A00" },
    ],
    sticker: { Y: "#F6C324", Y2: "#FBD65A", G: "#22A559", G2: "#8ED9AF", P: "#84CC16", P2: "#D9F99D", V: "#16A34A", V2: "#BBF7D0", O: "#F28B30", O2: "#F8C08C" },
    badge: { bg: "#22A559", text: "#FFFFFF" },
    fill: ["#22A559", "#14532D"],
    ui: { main: "#5BD38A", edge: "#15803D", soft: "#E1F6E6", line: "#34B86B" },
    fallback: "food",
  },
  outdoors: {
    key: "outdoors",
    tints: [
      { bg: "#E6EFDA", ink: "#3F6212" },
      { bg: "#DDF0FC", ink: "#075985" },
      { bg: "#F3E8D9", ink: "#7C4A1E" },
    ],
    sticker: { Y: "#E0A93B", Y2: "#EBCB8B", G: "#4D7C0F", G2: "#A3C585", P: "#8B5A2B", P2: "#D2B48C", V: "#0284C7", V2: "#93D3F5", O: "#B45309", O2: "#E8B07A" },
    badge: { bg: "#4D7C0F", text: "#FFFFFF" },
    fill: ["#4D7C0F", "#3B2A1A"],
    ui: { main: "#9BC25A", edge: "#4D7C0F", soft: "#E6EFDA", line: "#7FA83E" },
    fallback: "mountain",
  },
  chef: {
    key: "chef",
    tints: [
      { bg: "#FFE5D8", ink: "#C2410C" },
      { bg: "#FFF3D1", ink: "#7A5A00" },
      { bg: "#FDE0E0", ink: "#B91C1C" },
    ],
    sticker: { Y: "#F6C324", Y2: "#FBD65A", O: "#F97316", O2: "#FDBA74", P: "#EF4444", P2: "#FCA5A5", V: "#EA580C", V2: "#FED7AA", G: "#65A30D", G2: "#BEF264" },
    badge: { bg: "#F97316", text: "#FFFFFF" },
    fill: ["#F97316", "#7C2D12"],
    ui: { main: "#FF9A4D", edge: "#C2410C", soft: "#FFE5D8", line: "#F07F2C" },
    fallback: "pot",
  },
  glow: {
    key: "glow",
    tints: [
      { bg: "#FDE4EE", ink: "#C23E6E" },
      { bg: "#F2E6FF", ink: "#7E22CE" },
      { bg: "#FFEBDF", ink: "#C2410C" },
    ],
    sticker: { Y: "#F472B6", Y2: "#FBCFE8", P: "#EC4899", P2: "#F9A8D4", V: "#A855F7", V2: "#E9D5FF", O: "#FB923C", O2: "#FED7AA", G: "#F472B6", G2: "#FBCFE8" },
    badge: { bg: "#EC4899", text: "#FFFFFF" },
    fill: ["#EC4899", "#581C87"],
    ui: { main: "#FF8CC6", edge: "#BE185D", soft: "#FDE4EE", line: "#F06AAE" },
    fallback: "sparkle",
  },
  hustle: {
    key: "hustle",
    tints: [
      { bg: "#ECE5FE", ink: "#6D28D9" },
      { bg: "#FFF1C2", ink: "#7A5A00" },
      { bg: "#DDF5EE", ink: "#0F766E" },
    ],
    sticker: { Y: "#F5B700", Y2: "#FFD54A", V: "#7C3AED", V2: "#C4B5FD", P: "#7C3AED", P2: "#DDD6FE", G: "#14B8A6", G2: "#99F6E4", O: "#F5B700", O2: "#FFE08A" },
    badge: { bg: "#7C3AED", text: "#FFFFFF" },
    fill: ["#7C3AED", "#2E1065"],
    ui: { main: "#B79CFF", edge: "#6D28D9", soft: "#ECE5FE", line: "#9C7CF5" },
    fallback: "bag",
  },
  money: {
    key: "money",
    tints: [
      { bg: "#DBFAE6", ink: "#166534" },
      { bg: "#FFF5CF", ink: "#7A5A00" },
      { bg: "#E6FAF2", ink: "#047857" },
    ],
    sticker: { Y: "#EAB308", Y2: "#FDE68A", G: "#16A34A", G2: "#86EFAC", P: "#15803D", P2: "#BBF7D0", V: "#047857", V2: "#A7F3D0", O: "#EAB308", O2: "#FDE68A" },
    badge: { bg: "#15803D", text: "#FFFFFF" },
    fill: ["#15803D", "#052E16"],
    ui: { main: "#6BD98F", edge: "#15803D", soft: "#DBFAE6", line: "#3FBF6A" },
    fallback: "coin",
  },
  skill: {
    key: "skill",
    tints: [
      { bg: "#DDF0FC", ink: "#0369A1" },
      { bg: "#DEF8F4", ink: "#0F766E" },
      { bg: "#FEF7C3", ink: "#854D0E" },
    ],
    sticker: { Y: "#FACC15", Y2: "#FEF08A", V: "#0EA5E9", V2: "#BAE6FD", P: "#06B6D4", P2: "#A5F3FC", G: "#14B8A6", G2: "#99F6E4", O: "#0EA5E9", O2: "#BAE6FD" },
    badge: { bg: "#0EA5E9", text: "#FFFFFF" },
    fill: ["#0EA5E9", "#0C4A6E"],
    ui: { main: "#6CCBF5", edge: "#0369A1", soft: "#DDF0FC", line: "#3CB4EC" },
    fallback: "bulb",
  },
  workout: {
    key: "workout",
    tints: [
      { bg: "#FFE6D6", ink: "#C2410C" },
      { bg: "#FDE0E0", ink: "#B91C1C" },
      { bg: "#FFF3C4", ink: "#7A5A00" },
    ],
    sticker: { Y: "#FBBF24", Y2: "#FDE68A", O: "#F97316", O2: "#FDBA74", P: "#EF4444", P2: "#FCA5A5", V: "#DC2626", V2: "#FECACA", G: "#F97316", G2: "#FDBA74" },
    badge: { bg: "#EF4444", text: "#FFFFFF" },
    fill: ["#F97316", "#161615"],
    ui: { main: "#FF8A4C", edge: "#C2410C", soft: "#FFE6D6", line: "#F26B2A" },
    fallback: "move",
  },
  reading: {
    key: "reading",
    tints: [
      { bg: "#E5E7FF", ink: "#3730A3" },
      { bg: "#F7F0E1", ink: "#78501F" },
      { bg: "#EDE7FE", ink: "#6D3FD6" },
    ],
    sticker: { Y: "#F6C324", Y2: "#FBD65A", V: "#4F46E5", V2: "#C7D2FE", P: "#6366F1", P2: "#C7D2FE", O: "#B7791F", O2: "#F2D7A6", G: "#4F46E5", G2: "#C7D2FE" },
    badge: { bg: "#4F46E5", text: "#FFFFFF" },
    fill: ["#4F46E5", "#1E1B4B"],
    ui: { main: "#9FA6FF", edge: "#4338CA", soft: "#E5E7FF", line: "#7F87F5" },
    fallback: "book",
  },
  water: {
    key: "water",
    tints: [
      { bg: "#DCF3FD", ink: "#0369A1" },
      { bg: "#DDF8F6", ink: "#0F766E" },
      { bg: "#E6EEFF", ink: "#1D4ED8" },
    ],
    sticker: { Y: "#38BDF8", Y2: "#BAE6FD", G: "#14B8A6", G2: "#99F6E4", P: "#0EA5E9", P2: "#BAE6FD", V: "#2563EB", V2: "#BFDBFE", O: "#06B6D4", O2: "#A5F3FC" },
    badge: { bg: "#0EA5E9", text: "#FFFFFF" },
    fill: ["#0EA5E9", "#0C4A6E"],
    ui: { main: "#6CD3F5", edge: "#0369A1", soft: "#DCF3FD", line: "#3DBDE9" },
    fallback: "drink",
  },
  prayer: {
    key: "prayer",
    tints: [
      { bg: "#EFE7FE", ink: "#6D28D9" },
      { bg: "#FFF3CC", ink: "#7A5A00" },
      { bg: "#F5F0FF", ink: "#5B21B6" },
    ],
    sticker: { Y: "#F2C94C", Y2: "#FBE29A", V: "#7C3AED", V2: "#DDD6FE", P: "#A78BFA", P2: "#EDE9FE", O: "#E8B04B", O2: "#F7DDA4", G: "#8B5CF6", G2: "#DDD6FE" },
    badge: { bg: "#7C3AED", text: "#FFFFFF" },
    fill: ["#7C3AED", "#2E1065"],
    ui: { main: "#C3A6FF", edge: "#6D28D9", soft: "#EFE7FE", line: "#A685F5" },
    fallback: "pray",
  },
  sunrise: {
    key: "sunrise",
    tints: [
      { bg: "#FFEBD6", ink: "#C2410C" },
      { bg: "#FFF5CC", ink: "#7A5A00" },
      { bg: "#FDE4EC", ink: "#BE185D" },
    ],
    sticker: { Y: "#FBBF24", Y2: "#FDE68A", O: "#F97316", O2: "#FDBA74", P: "#F472B6", P2: "#FBCFE8", V: "#FB923C", V2: "#FED7AA", G: "#FBBF24", G2: "#FDE68A" },
    badge: { bg: "#F97316", text: "#FFFFFF" },
    fill: ["#FBBF24", "#7C2D12"],
    ui: { main: "#FFB347", edge: "#C2410C", soft: "#FFEBD6", line: "#F59A2C" },
    fallback: "sky",
  },
  kindness: {
    key: "kindness",
    tints: [
      { bg: "#FDE4EE", ink: "#BE185D" },
      { bg: "#FFEBDF", ink: "#C2410C" },
      { bg: "#FFF3CC", ink: "#7A5A00" },
    ],
    sticker: { Y: "#FBBF24", Y2: "#FDE68A", P: "#EC4899", P2: "#FBCFE8", V: "#F43F5E", V2: "#FECDD3", O: "#FB923C", O2: "#FED7AA", G: "#EC4899", G2: "#FBCFE8" },
    badge: { bg: "#EC4899", text: "#FFFFFF" },
    fill: ["#EC4899", "#161615"],
    ui: { main: "#FF8FB8", edge: "#BE185D", soft: "#FDE4EE", line: "#F26C9E" },
    fallback: "love",
  },
};

const BY_SLUG: Record<string, keyof typeof THEMES> = {
  "detty-december": "detty",
  "christmas-countdown": "christmas",
  "job-hunt-week": "job",
  "eat-clean-week": "eatClean",
  "hike-and-walk": "outdoors",
  "chef-mode": "chef",
  "glow-up": "glow",
  "side-hustle": "hustle",
  "save-money-week": "money",
  "learn-a-skill": "skill",
  "early-riser-3": "sunrise",
  "do-good-3": "kindness",
  "journal-3": "reading",
};

/** By words, for cards without a slug entry (and ones admins add later). First match wins. */
const BY_WORDS: [RegExp, keyof typeof THEMES][] = [
  [/christmas|xmas/i, "christmas"],
  [/detty|dirty december|december/i, "detty"],
  [/job|career|interview|\bcv\b/i, "job"],
  [/eat clean|healthy|diet/i, "eatClean"],
  [/hike|hiking|walk|outdoor|nature|touch grass/i, "outdoors"],
  [/chef|cook|recipe/i, "chef"],
  [/glow|beauty|self.?care|skincare/i, "glow"],
  [/hustle|business|side.?gig/i, "hustle"],
  [/sav(e|ing)|money|budget/i, "money"],
  [/skill|learn|study|course/i, "skill"],
  [/pray|bible|quran|holy|faith|church/i, "prayer"],
  [/read|book|journal/i, "reading"],
  [/water|hydrat|drink/i, "water"],
  [/workout|gym|fitness|exercise|run\b/i, "workout"],
  [/early|morning|sunrise/i, "sunrise"],
  [/good|kind|help/i, "kindness"],
];

export function bingoTheme(card: { slug: string; title?: string | null }): BingoTheme | null {
  const bySlug = BY_SLUG[card.slug];
  if (bySlug) return THEMES[bySlug];
  const text = `${card.slug.replace(/-/g, " ")} ${card.title ?? ""}`;
  for (const [re, key] of BY_WORDS) if (re.test(text)) return THEMES[key];
  return null;
}

/** A square's tint on this card (cycled so neighbours differ), or null for Delulu's default tints. */
export function themedTint(theme: BingoTheme | null | undefined, index: number): { bg: string; ink: string } | null {
  if (!theme) return null;
  const t = theme.tints;
  return t[(index * 2 + Math.floor(index / 3)) % t.length];
}

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

/** CSS variables that swap Delulu's yellow for this card's colour (see tailwind.config.js), or null. */
export function themeCssVars(theme: BingoTheme | null | undefined): Record<string, string> | null {
  const ui = theme?.ui;
  if (!ui) return null;
  return {
    "--yellow-rgb": rgb(ui.main),
    "--yellow-edge-rgb": rgb(ui.edge),
    "--yellow-soft-rgb": rgb(ui.soft),
    "--yellow-line-rgb": rgb(ui.line),
    "--yellow-edge": ui.edge,
    "--yellow-soft": ui.soft,
    "--delulu-yellow": ui.main,
    "--delulu-yellow-reserved": ui.main,
  };
}
