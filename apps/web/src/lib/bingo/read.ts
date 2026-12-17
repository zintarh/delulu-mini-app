import { isFirstWeekEligible, isFirstWeekSlug } from "@/lib/bingo/first-week";
import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { loadRewardsConfig } from "@/lib/rewards/config";
import { completionAmountFor, isCategoryEnabled } from "@/lib/rewards/rules";
import { loadSquares } from "@/lib/bingo/attempts";
import { perSquareFor } from "@/lib/bingo/reward";
import { buildSquares, type BingoCardView, type BingoView } from "@/lib/bingo/view";
import { arePhotosPrivate, privatePhotoWallets } from "@/lib/bingo/privacy";
import { boostSummary, dailyBoostCap } from "@/lib/bingo/boost";
import { boostersToday, loadBoosts } from "@/lib/bingo/boost-server";
import { MOVEMENT, lagosDayBounds, movementPhase } from "@/lib/movement/config";
export type { BingoCardView, BingoSquareView, BingoTierView, BingoView } from "@/lib/bingo/view";
import {
  DAY_MS,
  cyclePhase,
  daySlot,
  isBonusTier,
  rollingAttemptOver,
  rollingMissedDay,
  type BingoAttemptRow,
  type BingoCampaignRow,
  type BingoCycleRow,
  type BingoCycleTierRow,
  type BingoMission,
  type BingoVersionRow,
} from "@/lib/bingo/types";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/**
 * Short per-instance cache for what every viewer sees the same (cycles, versions,
 * tiers, player counts, faces). Each Bingo used to cost ~4 sequential database
 * round trips per request even before the viewer's own card; under load the same
 * rows were fetched thousands of times a minute. Concurrent misses share one
 * in-flight query, and failed reads are never cached. The viewer's own card,
 * squares and privacy are always read live.
 */
const SHARED_TTL_MS = 15_000;
const sharedCache = new Map<string, { at: number; value: Promise<unknown> }>();
function shared<T>(key: string, load: () => PromiseLike<T>, ttlMs = SHARED_TTL_MS): Promise<T> {
  const hit = sharedCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = Promise.resolve(load()).then((v) => {
    // A Supabase result carrying an error is returned but not kept.
    if (v && typeof v === "object" && (v as { error?: unknown }).error) sharedCache.delete(key);
    return v;
  });
  value.catch(() => sharedCache.delete(key));
  sharedCache.set(key, { at: Date.now(), value });
  if (sharedCache.size > 500) for (const [k, e] of sharedCache) if (Date.now() - e.at >= ttlMs) sharedCache.delete(k);
  return value;
}

/** The live Bingo list (one row per campaign), shared across viewers for a few seconds. */
export function liveBingoCampaigns(admin: Admin) {
  return shared("campaigns:live", () =>
    admin
      .from("bingo_campaigns")
      .select("*")
      .in("status", ["live", "paused"])
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  );
}

/** A version's missions and tiers rarely change; an edit shows within a minute. */
const versionById = (admin: Admin, id: string) =>
  shared(`version:${id}`, () => admin.from("bingo_versions").select("*").eq("id", id).maybeSingle(), 60_000);

/** Bingos are announced the day before they start — a later cycle stays out of sight until then. */
export const ANNOUNCE_AHEAD_MS = DAY_MS;
export function announced(cycle: { starts_at: string }, nowMs = Date.now()) {
  return Date.parse(cycle.starts_at) - nowMs <= ANNOUNCE_AHEAD_MS;
}

export async function profilesFor(admin: Admin, wallets: string[]) {
  if (wallets.length === 0) return new Map<string, { username: string | null; avatar: string | null }>();
  const { data } = await admin.from("profiles").select("address, username, pfp_url").in("address", wallets);
  return new Map(
    (data ?? []).map((p) => [String(p.address).toLowerCase(), { username: (p.username as string) ?? null, avatar: (p.pfp_url as string) ?? null }]),
  );
}

/** Is this attempt's card closed for good (cycle over, finalised, or a rolling day missed)? */
function attemptClosed(a: BingoAttemptRow, durationDays: number, cycleOver: boolean, nowMs = Date.now()) {
  if (a.status !== "active") return true;
  if (a.cycle_id == null) return rollingAttemptOver(a, durationDays, nowMs);
  return cycleOver;
}

export async function cardViews(
  admin: Admin,
  attempts: BingoAttemptRow[],
  missions: BingoMission[],
  tiers: { tier_key: string; label: string }[],
  opts: {
    cycleOver: boolean;
    viewer?: string | null;
    /** The signed-in wallet (cookie, not ?address): only it unlocks its own private photos. */
    session?: string | null;
    durationDays: number;
  },
): Promise<BingoCardView[]> {
  const [squares, profiles, privateWallets] = await Promise.all([
    loadSquares(admin, attempts.map((a) => a.id)),
    profilesFor(admin, attempts.map((a) => a.wallet)),
    privatePhotoWallets(admin, attempts.map((a) => a.wallet)),
  ]);
  const tierLabel = new Map(tiers.map((t) => [t.tier_key, t.label]));
  return attempts.map((a) => {
    const own = opts.viewer === a.wallet;
    // Other players only ever see approved, on-chain squares.
    const visible = (squares.get(a.id) ?? []).filter((s) => own || s.status === "filled");
    const p = profiles.get(a.wallet);
    const photosPrivate = privateWallets.has(a.wallet.toLowerCase());
    const built = buildSquares(missions, visible, attemptClosed(a, opts.durationDays, opts.cycleOver));
    return {
      attemptId: a.id,
      wallet: a.wallet,
      username: p?.username ?? null,
      avatarUrl: p?.avatar ?? null,
      tierKey: a.tier_key,
      tierLabel: tierLabel.get(a.tier_key) ?? a.tier_key,
      stake: Number(a.stake_amount),
      status: a.status,
      squaresFilled: a.squares_filled,
      requiredFilled: a.required_filled,
      lastFilledAt: a.last_filled_at,
      startedAt: a.started_at,
      endsAt: a.ends_at,
      photosPrivate,
      // Private: progress shows, the photos never leave the server.
      squares: photosPrivate && opts.session?.toLowerCase() !== a.wallet.toLowerCase() ? built.map((sq) => ({ ...sq, photoUrl: null })) : built,
    };
  });
}

/** Pick the cycle to show from all of a campaign's cycles (one query instead of two). */
function pickCycle(cycles: BingoCycleRow[], nowMs = Date.now()): BingoCycleRow | null {
  const live = cycles
    .filter((c) => ["scheduled", "setting_up", "ready", "failed", "ending"].includes(c.status) && Date.parse(c.ends_at) > nowMs)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  if (live[0]) return live[0];
  return [...cycles].filter((c) => c.status !== "cancelled").sort((a, b) => b.cycle_number - a.cycle_number)[0] ?? null;
}

/** The viewer's own card in one query: squares (pending ones included) + today's state from them. */
async function myCard(
  admin: Admin,
  a: BingoAttemptRow,
  missions: BingoMission[],
  tierLabel: string,
  window: { startsAt: string; endsAt: string; cycleOver: boolean },
  durationDays: number,
  session: string | null | undefined,
) {
  const [squareMap, photosPrivate] = await Promise.all([loadSquares(admin, [a.id]), arePhotosPrivate(admin, a.wallet)]);
  const rows = squareMap.get(a.id) ?? [];
  const today = daySlot(window.startsAt, window.endsAt);
  const todayUsed = today != null && rows.some((r) => r.slot_index === today && r.status === "filled");
  const phase = cyclePhase({ starts_at: window.startsAt, ends_at: window.endsAt });
  const nextSquareAt =
    phase === "upcoming"
      ? window.startsAt
      : today != null && todayUsed && today + 1 < durationDays
        ? new Date(Date.parse(window.startsAt) + (today + 1) * DAY_MS).toISOString()
        : null;
  const card: BingoCardView = {
    attemptId: a.id,
    wallet: a.wallet,
    username: null,
    avatarUrl: null,
    tierKey: a.tier_key,
    tierLabel,
    stake: Number(a.stake_amount),
    status: a.status,
    squaresFilled: a.squares_filled,
    requiredFilled: a.required_filled,
    lastFilledAt: a.last_filled_at,
    startedAt: a.started_at,
    endsAt: a.ends_at,
    photosPrivate,
    // A private card asked for by ?address (not the owner's session) shows progress only.
    squares: buildSquares(missions, rows, attemptClosed(a, durationDays, window.cycleOver)).map((sq) =>
      photosPrivate && session?.toLowerCase() !== a.wallet.toLowerCase() ? { ...sq, photoUrl: null } : sq,
    ),
  };
  return { card, phase, today, todayUsed, nextSquareAt };
}

/** A few faces for the facepile: the latest players, people with a profile photo first. Shared across viewers. */
function facesFor(admin: Admin, p: { campaignId: string; cycleId: string | null; nowIso: string }): Promise<NonNullable<BingoView["faces"]>> {
  return shared(`faces:${p.campaignId}:${p.cycleId ?? "rolling"}`, async () => {
    const base = admin.from("bingo_attempts").select("wallet").order("started_at", { ascending: false }).limit(12);
    const { data: recent, error } = p.cycleId
      ? await base.eq("cycle_id", p.cycleId)
      : await base.eq("campaign_id", p.campaignId).is("cycle_id", null).gt("ends_at", p.nowIso);
    if (error) throw error;
    const wallets = [...new Set((recent ?? []).map((r) => String(r.wallet).toLowerCase()))];
    const profiles = await profilesFor(admin, wallets);
    return wallets
      .map((w) => ({ address: w, username: profiles.get(w)?.username ?? null, pfpUrl: profiles.get(w)?.avatar ?? null }))
      .sort((a, b) => Number(!!b.pfpUrl) - Number(!!a.pfpUrl))
      .slice(0, 3);
  }).catch(() => []);
}

/**
 * Everything one Bingo card on screen needs, in three parallel rounds:
 * (cycles, version, config, rolling stats) → (tiers, players, my attempt) → my squares.
 */
export async function buildBingoView(
  admin: Admin,
  campaign: BingoCampaignRow,
  viewer: string | null,
  /** The signed-in wallet (cookie). Private photos only show to it. */
  session?: string | null,
): Promise<BingoView | null> {
  const rolling = campaign.enrollment === "rolling";
  const nowIso = new Date().toISOString();
  const [cyclesRes, currentVersionRes, config, rollingCount, rollingMine] = await Promise.all([
    rolling ? Promise.resolve({ data: [] }) : shared(`cycles:${campaign.id}`, () => admin.from("bingo_cycles").select("*").eq("campaign_id", campaign.id)),
    campaign.current_version_id ? versionById(admin, campaign.current_version_id) : Promise.resolve({ data: null }),
    loadRewardsConfig(admin),
    rolling
      ? shared(`rolling-count:${campaign.id}`, () =>
          admin
            .from("bingo_attempts")
            .select("id", { count: "exact", head: true })
            .eq("campaign_id", campaign.id)
            .is("cycle_id", null)
            .gt("ends_at", nowIso),
        )
      : Promise.resolve({ count: 0 }),
    rolling && viewer
      ? admin
          .from("bingo_attempts")
          .select("*")
          .eq("campaign_id", campaign.id)
          .is("cycle_id", null)
          .eq("wallet", viewer)
          .order("started_at", { ascending: false })
          .limit(1)
      : Promise.resolve({ data: [] }),
  ]);
  const cycle = rolling ? null : pickCycle((cyclesRes.data ?? []) as BingoCycleRow[]);
  const live = campaign.status === "live";

  let tiers: BingoCycleTierRow[] = [];
  let players = 0;
  let me: BingoView["me"] = null;
  let joinable = false;
  let firstWeekOk = true;
  let v = currentVersionRes.data as BingoVersionRow | null;
  // Started as soon as the player count is known, so it runs alongside the viewer's own card.
  let facesPromise: Promise<NonNullable<BingoView["faces"]>> = Promise.resolve([]);

  if (rolling) {
    if (!v) return null;
    players = (rollingCount as { count: number | null }).count ?? 0;
    if (players > 0) facesPromise = facesFor(admin, { campaignId: campaign.id, cycleId: null, nowIso });
    const mine = ((rollingMine as { data: unknown[] | null }).data?.[0] as BingoAttemptRow | undefined) ?? null;
    const mineOver = mine ? attemptClosed(mine, campaign.duration_days, false) : true;
    // Show the last attempt for a day after it ends (results), then move on.
    if (mine && (!mineOver || Date.now() - Date.parse(mine.ends_at) < DAY_MS)) {
      // A card keeps the terms it started on (stake, reward), even after the Bingo is edited.
      if (mine.version_id !== v.id) {
        const { data: own } = await versionById(admin, mine.version_id);
        if (own) v = own as BingoVersionRow;
      }
      const label = v.tiers.find((t) => t.key === mine.tier_key)?.label ?? mine.tier_key;
      const r = await myCard(admin, mine, v.missions, label, { startsAt: mine.started_at, endsAt: mine.ends_at, cycleOver: false }, campaign.duration_days, session);
      const missedDay = mine.required_filled < campaign.duration_days && rollingMissedDay(mine);
      me = { ...r.card, phase: mineOver ? "ended" : r.phase, today: r.today, todayUsed: r.todayUsed, nextSquareAt: r.nextSquareAt, dayOrdered: true, missedDay };
      // Daily top-up: money cards with an on-chain commitment. The button stays hidden
      // until the live market accepts boostCommitment.
      if (mine.forfeit_commitment_id != null && Number(mine.stake_amount) > 0) {
        const [boosts, boosters] = await Promise.all([loadBoosts(admin, mine.id), boostersToday(admin)]);
        const kept = r.card.squares.filter((sq) => sq.state === "filled").map((sq) => sq.index);
        const stake = Number(mine.stake_amount);
        const sum = boostSummary({ startStake: stake, boosts, keptSlots: kept, days: campaign.duration_days, startedAt: mine.started_at });
        // Top up anytime (ForfeitMarket v5, 26 Nov): before today's photo it counts for
        // today, after it for tomorrow. None once the last day is done (the goal has ended).
        const nextDay = r.today != null && r.todayUsed ? r.today + 1 : r.today;
        const openSlot = !mineOver && !missedDay && nextDay != null && nextDay < campaign.duration_days ? nextDay : null;
        const { startMs, endMs } = lagosDayBounds();
        const rankedToday =
          movementPhase() === "live"
            ? boosts.filter((b) => b.atMs >= startMs && b.atMs < endMs && Math.floor(b.amount) >= MOVEMENT.minG).length
            : 0;
        me.boost = {
          pot: sum.pot,
          pct: sum.pct,
          cashback: sum.cashback,
          boostedKeptDays: sum.boostedKeptDays,
          perfect: sum.perfect,
          commitmentId: Number(mine.forfeit_commitment_id),
          boostedSlots: [...new Set(boosts.map((b) => b.slot))].sort((x, y) => x - y),
          boostedToday: r.today != null && boosts.some((b) => b.slot === r.today),
          openSlot,
          capFromStake: dailyBoostCap(stake, 0),
          boostersToday: boosters,
          rankedToday,
        };
      }
    }
    // One-time rolling Bingos (Delulu Debut) are an onboarding card: one per wallet, ever.
    // One-time Bingos are finished once per person: a missed day ends the card, not the chance.
    const usedUp = !!mine && mine.required_filled >= campaign.duration_days;
    joinable = live && mineOver && !(campaign.recurrence === "one_time" && usedUp);
    // Your First Week: new and invited players only.
    if (isFirstWeekSlug(campaign.slug)) {
      firstWeekOk = await isFirstWeekEligible(admin, viewer);
      joinable = joinable && firstWeekOk;
    }
  } else if (cycle) {
    const [{ data: t }, { count }, mineRes, cycleVersion] = await Promise.all([
      shared(`tiers:${cycle.id}`, () => admin.from("bingo_cycle_tiers").select("*").eq("cycle_id", cycle.id).order("sort_order")),
      shared(`cycle-count:${cycle.id}`, () => admin.from("bingo_attempts").select("id", { count: "exact", head: true }).eq("cycle_id", cycle.id)),
      viewer
        ? admin.from("bingo_attempts").select("*").eq("cycle_id", cycle.id).eq("wallet", viewer).maybeSingle()
        : Promise.resolve({ data: null }),
      // A running cycle keeps the version it started on, even after an edit.
      v && v.id === cycle.version_id ? Promise.resolve({ data: v }) : versionById(admin, cycle.version_id),
    ]);
    v = cycleVersion.data as BingoVersionRow | null;
    if (!v) return null;
    tiers = (t ?? []) as BingoCycleTierRow[];
    players = count ?? 0;
    if (players > 0) facesPromise = facesFor(admin, { campaignId: campaign.id, cycleId: cycle.id, nowIso });
    const mine = mineRes.data as BingoAttemptRow | null;
    if (mine) {
      const label = tiers.find((x) => x.tier_key === mine.tier_key)?.label ?? mine.tier_key;
      const r = await myCard(admin, mine, v.missions, label, { startsAt: cycle.starts_at, endsAt: cycle.ends_at, cycleOver: cyclePhase(cycle) === "ended" }, campaign.duration_days, session);
      me = { ...r.card, phase: r.phase, today: r.today, todayUsed: r.todayUsed, nextSquareAt: r.nextSquareAt, dayOrdered: false, missedDay: false };
    }
    // Join until the last day starts — a later joiner couldn't fill a single required square.
    const allReady = tiers.length > 0 && tiers.every((x) => x.setup_step === "ready");
    joinable = live && !me && cycle.status === "ready" && allReady && announced(cycle) && Date.now() < Date.parse(cycle.ends_at) - DAY_MS;
  } else if (!v) {
    return null;
  }
  const photos: string[] = [];

  const faces = await facesPromise;

  const completionTiers = rolling ? config.goalCompletion : config.campaignCompletion;
  return {
    id: campaign.id,
    slug: campaign.slug,
    title: campaign.title,
    description: campaign.description,
    coverImageUrl: campaign.cover_image_url,
    createdAt: campaign.created_at ?? null,
    durationDays: campaign.duration_days,
    enrollment: campaign.enrollment,
    recurrence: campaign.recurrence,
    missions: v.missions,
    cycle: cycle
      ? {
          id: cycle.id,
          number: cycle.cycle_number,
          startsAt: cycle.starts_at,
          endsAt: cycle.ends_at,
          phase: cyclePhase(cycle),
          today: daySlot(cycle.starts_at, cycle.ends_at),
          joinable,
          joinClosesAt: new Date(Date.parse(cycle.ends_at) - DAY_MS).toISOString(),
        }
      : null,
    // Bonus squares' free campaigns are plumbing, not stakes to pick.
    tiers:
      tiers.length > 0
        ? tiers.filter((t) => !isBonusTier(t.tier_key)).map((t) => ({
            key: t.tier_key,
            label: t.label,
            stake: Number(t.stake_amount),
            forfeitPct: t.forfeit_pct,
            campaignId: t.community_campaign_id,
            challengeId: t.on_chain_challenge_id,
            ready: t.setup_step === "ready",
          }))
        : v.tiers.map((t) => ({
            key: t.key,
            label: t.label,
            stake: t.stake,
            forfeitPct: t.forfeitPct,
            campaignId: null,
            challengeId: null,
            ready: rolling,
            completionReward: t.completionReward,
            rewardPerSquare: t.rewardPerSquare,
            potShare: t.potShare,
          })),
    joinable,
    // Paused Bingos (e.g. Delulu Debut, replaced by First Week) only show to people still playing them.
    // A card you're still playing always shows. An ended or missed card doesn't keep a
    // Bingo on your lists — a live Bingo shows anyway (as a fresh start), a paused one goes.
    visible:
      (!!me && me.phase !== "ended" && !me.missedDay) ||
      (campaign.status === "live" && ((rolling && firstWeekOk) || (cycle != null && cyclePhase(cycle) !== "ended" && announced(cycle)))),
    players,
    faces,
    photos,
    rewards: {
      perProof: isCategoryEnabled(config, "daily_proof") ? perSquareFor(v.tiers, me?.tierKey ?? null, config.dailyProof.amount) : 0,
      completion:
        isCategoryEnabled(config, rolling ? "goal_completion" : "campaign_completion")
          ? completionAmountFor(campaign.duration_days, completionTiers.tiers)
          : 0,
    },
    me,
  };
}
