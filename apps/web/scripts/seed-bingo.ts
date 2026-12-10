/**
 * Seeds the launch Bingos (idempotent by slug; an existing Bingo is left alone).
 *
 *   Outside Your Bubble — always-on 7-day Bingo (own clock), 1k/2k/3k G$ tiers
 *   Everyday Life       — same format, saved as a draft for a later launch
 *   Delulu Debut — the evergreen 3-day newcomer Bingo (stake the 1,000 G$ gift,
 *     100 G$ a photo, personal clock), live, one card per wallet
 *   Prayer Streak — 3 days of you praying, same terms, replayable
 *   Little Adventures / Good Vibes Only — more 3-day Bingos, saved as drafts
 *   Prayer Week, Read Your Holy Book (7-day) · Do Good for 3 Days — faith & kindness, Season 2 stakes
 *
 * 7-day tiers: Starter 1,000 (+500 to finish) · Pro 2,000 (+1,200) · Elite 3,000 (+2,000).
 *
 * Usage (from apps/web):  npx tsx --env-file=.env.local scripts/seed-bingo.ts [--apply]
 */
import { createClient } from "@supabase/supabase-js";
import { lagosMidnight, versionSchemaFor, DAY_MS, type BingoMission, type BingoTier } from "../src/lib/bingo/types";

const APPLY = process.argv.includes("--apply");

// Always-on 7-day Bingos: your own clock from the moment you join; a missed day forfeits the stake.
// Finish to get the stake back plus the tier's finishing reward (and 100 G$ a photo).
const WEEKLY_TIERS: BingoTier[] = [
  // Season 2: 5k minimum; the finish bonus is 30% of the stake.
  { key: "starter", label: "Starter", stake: 5_000, forfeitPct: 0, completionReward: 1_500 },
  { key: "pro", label: "Pro", stake: 10_000, forfeitPct: 0, completionReward: 3_000 },
  { key: "elite", label: "Elite", stake: 20_000, forfeitPct: 0, completionReward: 6_000 },
];
// 3-day Bingos: stake the 1,000 G$ welcome gift, earn 100 G$ a photo, get the stake back on finishing.
const NEWCOMER_TIERS: BingoTier[] = [{ key: "entry", label: "Entry", stake: 1000, forfeitPct: 0, rewardPerSquare: 100 }];

const m = (title: string, bonus = false): BingoMission => ({ title, bonus });

type Seed = {
  slug: string;
  title: string;
  description: string;
  duration: 3 | 7;
  enrollment: "fixed" | "rolling";
  recurrence: "one_time" | "automatic" | "manual";
  status: "live" | "draft";
  sort: number;
  missions: BingoMission[];
  tiers: BingoTier[];
  firstCycle?: string; // Lagos date
};

// Season 2 Bingos: 7 or 3 days, 5k+ stakes. Finish bonus 30% of stake (7-day), 15% (3-day).
const workoutTiers: BingoTier[] = [{ key: "committed", label: "Committed", stake: 10_000, forfeitPct: 0, completionReward: 3_000 }];
const weekTiers: BingoTier[] = [{ key: "starter", label: "Starter", stake: 5_000, forfeitPct: 0, completionReward: 1_500 }];
const threeDayTiers: BingoTier[] = [{ key: "starter", label: "Starter", stake: 5_000, forfeitPct: 0, completionReward: 750 }];

/** Season 2 ladders, same as scripts/season-tiers.ts: 7-day 10k–100k at 10/12/15% back, 3-day 2k–5k at 4%. */
const S2_LABEL: Record<number, string> = { 2_000: "Light", 3_000: "Easy", 5_000: "Starter", 10_000: "Committed", 20_000: "Pro", 30_000: "Pro+", 50_000: "Gold", 100_000: "Gold+" };
const s2Tiers = (days: 3 | 7): BingoTier[] =>
  (days === 7 ? [10_000, 20_000, 30_000, 50_000, 100_000] : [2_000, 3_000, 5_000]).map((stake) => ({
    key: S2_LABEL[stake].toLowerCase().replace("+", "_plus"),
    label: S2_LABEL[stake],
    stake,
    forfeitPct: 0,
    completionReward: Math.round((stake * (days === 7 ? (stake >= 50_000 ? 0.2 : stake >= 20_000 ? 0.18 : 0.15) : 0.08)) / 10) * 10,
  }));

/** New-player cards: 100 G$ (one daily claim covers it), 7 days, stake back on a full card. */
const STARTER_TIER: BingoTier[] = [{ key: "entry", label: "Entry", stake: 100, forfeitPct: 0 }];

/** Today's live ladders (Dec 2026, from 1k for 7-day cards): 1% of the stake back a photo, 3% to finish. */
/** Detty December, Christmas, Job Hunt, Eat Clean, Hike & Walk (10 Dec 2026): from 5,000 G$. 1% of the stake back a photo; 3% (7-day) or 7% (3-day) to finish. */
const LIVE_7D: BingoTier[] = [
  { key: "starter", label: "Starter", stake: 5_000, forfeitPct: 0, rewardPerSquare: 50, completionReward: 150 },
  { key: "pro", label: "Pro", stake: 10_000, forfeitPct: 0, rewardPerSquare: 100, completionReward: 300 },
  { key: "elite", label: "Elite", stake: 20_000, forfeitPct: 0, rewardPerSquare: 200, completionReward: 600 },
  { key: "gold", label: "Gold", stake: 50_000, forfeitPct: 0, rewardPerSquare: 500, completionReward: 1_500 },
  { key: "diamond", label: "Diamond", stake: 100_000, forfeitPct: 0, rewardPerSquare: 1_000, completionReward: 3_000 },
];
/** Everyday cards from 1,000 G$ (no 500 tier): 1% of the stake back a photo, 3% to finish. */
const FROM_1K_7D: BingoTier[] = [
  { key: "starter", label: "Starter", stake: 1_000, forfeitPct: 0, rewardPerSquare: 10, completionReward: 30 },
  { key: "pro", label: "Pro", stake: 2_500, forfeitPct: 0, rewardPerSquare: 25, completionReward: 75 },
  { key: "elite", label: "Elite", stake: 5_000, forfeitPct: 0, rewardPerSquare: 50, completionReward: 150 },
  { key: "gold", label: "Gold", stake: 20_000, forfeitPct: 0, rewardPerSquare: 200, completionReward: 600 },
  { key: "diamond", label: "Diamond", stake: 100_000, forfeitPct: 0, rewardPerSquare: 1_000, completionReward: 3_000 },
];
const LIVE_3D: BingoTier[] = [
  { key: "starter", label: "Starter", stake: 5_000, forfeitPct: 0, rewardPerSquare: 50, completionReward: 350 },
  { key: "pro", label: "Pro", stake: 10_000, forfeitPct: 0, rewardPerSquare: 100, completionReward: 700 },
  { key: "elite", label: "Elite", stake: 20_000, forfeitPct: 0, rewardPerSquare: 200, completionReward: 1_400 },
];

const SEEDS: Seed[] = [
  // ── December 2026 cards (10 Dec): fun, seasonal and career ──
  {
    slug: "detty-december",
    title: "Detty December",
    description: "Seven days of living your best December. One photo a day of the plans you said you'd do.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("Your December outfit"),
      m("An outing with your friends"),
      m("A party, owambe or concert"),
      m("A new place you went"),
      m("A link-up with family or old friends"),
      m("Your favourite December food"),
      m("Your best December moment"),
    ],
    tiers: LIVE_7D,
  },
  {
    slug: "christmas-countdown",
    title: "Christmas Countdown",
    description: "Seven days to Christmas. One photo a day of getting ready.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("Christmas decorations"),
      m("A gift you bought or wrapped"),
      m("Christmas food being made"),
      m("Carols, a Christmas song or movie"),
      m("Your Christmas outfit"),
      m("Church or a Christmas service"),
      m("Christmas with your people"),
    ],
    tiers: LIVE_7D,
  },
  {
    slug: "job-hunt-week",
    title: "Job Hunt Week",
    description: "Seven days of going after the job. One photo a day of a step you took. Hide personal details.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("Your updated CV"),
      m("Your LinkedIn or job profile"),
      m("A job you applied for"),
      m("A cover letter you wrote"),
      m("Another application sent"),
      m("You practising for an interview"),
      m("Your applications this week"),
    ],
    tiers: LIVE_7D,
  },
  {
    slug: "eat-clean-week",
    title: "Eat Clean Week",
    description: "Seven days of eating well. One photo a day of a healthy plate.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("A healthy breakfast"),
      m("Fruit as a snack"),
      m("A home-made lunch"),
      m("A plate full of vegetables"),
      m("Water with your meal"),
      m("A healthy dinner"),
      m("Your best healthy plate this week"),
    ],
    tiers: LIVE_7D,
  },
  {
    slug: "hike-and-walk",
    title: "Hike & Walk",
    description: "Three days of getting outside. One photo a day from your hike or walk.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [m("Your shoes, ready to go"), m("The trail or path you took"), m("The view on your walk")],
    tiers: LIVE_3D,
  },
  {
    slug: "chef-mode",
    title: "Chef Mode",
    description: "Seven days of cooking for yourself. One photo a day of a meal you made.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("Your ingredients laid out"),
      m("You cooking"),
      m("A breakfast you made"),
      m("A lunch you made"),
      m("A dinner you made"),
      m("A dish you've never cooked before"),
      m("Your best plate this week"),
    ],
    tiers: FROM_1K_7D,
  },
  {
    slug: "glow-up",
    title: "Glow Up",
    description: "Seven days, one small glow-up step a day. Show us.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("Your skincare routine"),
      m("A fresh hairstyle or haircut"),
      m("An outfit you feel good in"),
      m("Your workout or walk"),
      m("Your clean space"),
      m("A healthy meal"),
      m("Your glow-up, day 7"),
    ],
    tiers: FROM_1K_7D,
  },
  {
    slug: "side-hustle",
    title: "Side Hustle",
    description: "Seven days of building your hustle. One photo a day of the work.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("Your workspace"),
      m("What you sell or make"),
      m("A post promoting your hustle"),
      m("Working on an order or project"),
      m("A happy customer or a sale"),
      m("Something you learned for your business"),
      m("Your hustle, day 7"),
    ],
    tiers: FROM_1K_7D,
  },
  {
    slug: "save-money-week",
    title: "Save Money Week",
    description: "Seven days of keeping your money. One photo a day of how you saved.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("Your savings goal written down"),
      m("A meal from home instead of buying"),
      m("Money moved to savings"),
      m("A no-spend day"),
      m("Something you fixed instead of replacing"),
      m("Your budget for the week"),
      m("Your savings, day 7"),
    ],
    tiers: FROM_1K_7D,
  },
  {
    slug: "learn-a-skill",
    title: "Learn a Skill",
    description: "Seven days of learning something new. One photo a day of your practice.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 2,
    missions: [
      m("The skill you're learning"),
      m("Your first lesson"),
      m("Your notes"),
      m("You practising"),
      m("Something you made"),
      m("A harder lesson"),
      m("What you can do now, day 7"),
    ],
    tiers: FROM_1K_7D,
  },

  {
    slug: "start-workout",
    title: "Workout for 7 days",
    description: "Seven days of moving your body. One photo a day. Stake 100 G$ — it comes back when you finish.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 1,
    missions: [
      m("A stretch to start the day"),
      m("A walk or a run"),
      m("30 squats"),
      m("Your workout"),
      m("A meal after you move"),
      m("A 60-second plank"),
      m("How you feel after 7 days"),
    ],
    tiers: STARTER_TIER,
  },
  {
    slug: "start-reading",
    title: "Read for 7 days",
    description: "Seven days, a few pages a day. Stake 100 G$ — it comes back when you finish.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 1,
    missions: [
      m("The book you're reading"),
      m("Where you read"),
      m("A page that made you think"),
      m("Read with a drink"),
      m("A line you liked"),
      m("How far you've read"),
      m("You after 7 days of reading"),
    ],
    tiers: STARTER_TIER,
  },
  {
    slug: "start-hydrate",
    title: "Stay hydrated",
    description: "Seven days of drinking water. One photo a day. Stake 100 G$ — it comes back when you finish.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 1,
    missions: [
      m("Your first glass of water"),
      m("Your water bottle"),
      m("A glass with a meal"),
      m("Water in the afternoon"),
      m("Refilling your bottle"),
      m("Water before bed"),
      m("You, hydrated, day 7"),
    ],
    tiers: STARTER_TIER,
  },
  {
    slug: "start-prayer",
    title: "Pray for 7 days",
    description: "Seven days of prayer. One photo a day. Stake 100 G$ — it comes back when you finish.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 1,
    missions: [
      m("You praying this morning"),
      m("Your prayer spot"),
      m("A prayer you wrote down"),
      m("You praying before a meal"),
      m("A quiet moment of prayer"),
      m("You praying at night"),
      m("Your day-7 prayer"),
    ],
    tiers: STARTER_TIER,
  },
  {
    slug: "workout-week",
    title: "Workout Week",
    description: "Seven days of moving your body. One photo a day proves it.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 3,
    missions: [
      m("Morning stretch"),
      m("A 20-minute walk or run"),
      m("30 squats"),
      m("Your workout selfie"),
      m("A healthy meal after you train"),
      m("Plank for 60 seconds"),
      m("Your post-workout glow"),
    ],
    tiers: workoutTiers,
  },
  {
    slug: "reading-week",
    title: "Read Every Day",
    description: "Seven days, a few pages a day. Show us what you're reading.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 4,
    missions: [
      m("The book you're reading"),
      m("Your reading spot"),
      m("A page that made you think"),
      m("Read with your favourite drink"),
      m("A line you love from your book"),
      m("How far you've read"),
      m("Finished a chapter selfie"),
    ],
    tiers: weekTiers,
  },
  {
    slug: "journal-3",
    title: "Journal for 3 Days",
    description: "Three days of putting your thoughts on paper.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 6,
    missions: [m("Today's journal page"), m("Something you're grateful for"), m("Your plan for tomorrow")],
    tiers: threeDayTiers,
  },
  {
    slug: "water-3",
    title: "Drink More Water",
    description: "Three days of staying hydrated.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 7,
    missions: [m("Your first glass of water today"), m("Your water bottle on the go"), m("Your last glass of water before bed")],
    tiers: threeDayTiers,
  },
  {
    slug: "early-riser-3",
    title: "Early Riser",
    description: "Three mornings of starting your day early.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 8,
    missions: [m("Your morning sky"), m("Your morning routine"), m("Breakfast before 9am")],
    tiers: threeDayTiers,
  },
  {
    // One-time welcome week for new and referred players (lib/bingo/first-week.ts):
    // 500 G$ a photo + the 250 weekly bonus + 3,000 to finish = 6,750 G$ (~₦1,000, kept under it).
    slug: "first-week",
    title: "Your First Week",
    description: "Show up 7 days in a row — one photo a day — and earn your welcome bonus. New players only, once.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "draft",
    sort: 0,
    missions: [
      m("Share a selfie"),
      m("Show us what you ate today"),
      m("Something you love"),
      m("Capture the sky"),
      m("Show us your outfit"),
      m("Your happy place"),
      m("Something that made you smile"),
    ],
    tiers: [{ key: "entry", label: "First week", stake: 1_000, forfeitPct: 0, rewardPerSquare: 500, completionReward: 3_000 }],
  },
  {
    slug: "outside-your-bubble",
    title: "Outside Your Bubble Bingo",
    description: "Seven days, seven small moments outside your usual. One photo a day fills your card.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 10,
    missions: [
      m("Show us what you ate today"),
      m("Find something beautiful"),
      m("Show us your outfit"),
      m("Try something new"),
      m("Capture the sky"),
      m("Show us your happy place"),
      m("Share something that made you smile"),
    ],
    tiers: WEEKLY_TIERS,
  },
  {
    slug: "everyday-life",
    title: "Everyday Life Bingo",
    description: "The little things that make your week. One photo a day fills your card.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "draft",
    sort: 20,
    missions: [
      m("Your favourite drink"),
      m("Something colourful"),
      m("Your current view"),
      m("Your favourite snack"),
      m("Something you love"),
      m("A picture with a friend"),
      m("Your favourite part of the week"),
    ],
    tiers: WEEKLY_TIERS,
  },
  {
    slug: "delulu-debut",
    title: "Delulu Debut",
    description: "Your debut: three days, three photos. Starts the moment you join.",
    duration: 3,
    enrollment: "rolling",
    // Onboarding card: always open to new players, one card per wallet.
    recurrence: "one_time",
    status: "live",
    sort: 1,
    missions: [m("Share a selfie"), m("Something you love"), m("Something that made you smile")],
    tiers: NEWCOMER_TIERS,
  },
  {
    slug: "prayer-streak",
    title: "Prayer Streak",
    description: "Three days of prayer — one photo of you praying each day.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "live",
    sort: 2,
    missions: [m("Day 1 · You praying"), m("Day 2 · You praying"), m("Day 3 · You praying")],
    tiers: NEWCOMER_TIERS,
  },
  {
    slug: "little-adventures",
    title: "Little Adventures",
    description: "Three days of small adventures.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "draft",
    sort: 2,
    missions: [m("Somewhere you went"), m("Something new you tried"), m("Something interesting you discovered")],
    tiers: NEWCOMER_TIERS,
  },
  {
    slug: "good-vibes-only",
    title: "Good Vibes Only",
    description: "Three days of good vibes.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "automatic",
    status: "draft",
    sort: 3,
    missions: [m("Your favourite food"), m("Your favourite place"), m("Something that makes you happy")],
    tiers: NEWCOMER_TIERS,
  },
  {
    slug: "prayer-week",
    title: "Prayer Week",
    description: "Seven days of prayer. One photo of you praying each day.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 5,
    missions: [
      m("You praying this morning"),
      m("Your prayer spot"),
      m("You praying before a meal"),
      m("A prayer you wrote down"),
      m("You praying with someone"),
      m("You praying at night"),
      m("Your end-of-week prayer selfie"),
    ],
    tiers: s2Tiers(7),
  },
  {
    slug: "holy-book-week",
    title: "Read Your Holy Book",
    description: "Seven days in the Bible or the Quran. One photo a day of what you read.",
    duration: 7,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 5,
    missions: [
      m("Your Bible or Quran"),
      m("Today's chapter or surah"),
      m("A verse that spoke to you"),
      m("Where you read today"),
      m("Read with your morning drink"),
      m("A verse you wrote down"),
      m("Your 7-day reading selfie"),
    ],
    tiers: s2Tiers(7),
  },
  {
    slug: "do-good-3",
    title: "Do Good for 3 Days",
    description: "Three days, three good deeds. One photo of something good you did each day.",
    duration: 3,
    enrollment: "rolling",
    recurrence: "one_time",
    status: "live",
    sort: 6,
    missions: [m("Something good you did today"), m("You helping someone"), m("A kind thing you did for a friend")],
    tiers: s2Tiers(3),
  },
];

async function main() {
  const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

  for (const s of SEEDS) {
    versionSchemaFor(s.duration).parse({ missions: s.missions, tiers: s.tiers });
    const { data: existing } = await admin.from("bingo_campaigns").select("id").eq("slug", s.slug).maybeSingle();
    if (existing) {
      console.log(`skip ${s.slug} (exists)`);
      continue;
    }
    const starts = s.firstCycle ? lagosMidnight(s.firstCycle) : null;
    console.log(`${APPLY ? "create" : "would create"} ${s.slug}${starts ? ` — cycle 1 ${starts.toISOString()} → ${new Date(starts.getTime() + s.duration * DAY_MS).toISOString()}` : ""}`);
    if (!APPLY) continue;

    const { data: camp, error } = await admin
      .from("bingo_campaigns")
      .insert({
        slug: s.slug,
        title: s.title,
        description: s.description,
        duration_days: s.duration,
        enrollment: s.enrollment,
        recurrence: s.recurrence,
        status: s.status,
        sort_order: s.sort,
        created_by: "seed",
      })
      .select("id")
      .single();
    if (error) throw error;
    const { data: ver, error: vErr } = await admin
      .from("bingo_versions")
      .insert({ campaign_id: camp.id, version: 1, missions: s.missions, tiers: s.tiers, created_by: "seed" })
      .select("id")
      .single();
    if (vErr) throw vErr;
    await admin.from("bingo_campaigns").update({ current_version_id: ver.id }).eq("id", camp.id);
    if (starts) {
      const { error: cErr } = await admin.from("bingo_cycles").insert({
        campaign_id: camp.id,
        version_id: ver.id,
        cycle_number: 1,
        starts_at: starts.toISOString(),
        ends_at: new Date(starts.getTime() + s.duration * DAY_MS).toISOString(),
      });
      if (cErr) throw cErr;
    }
  }
  if (!APPLY) console.log("Dry run — pass --apply to write.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
