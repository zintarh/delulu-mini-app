import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { privatePhotoWallets } from "@/lib/bingo/privacy";

export const dynamic = "force-dynamic";

/** How far back the feed looks, and how many it shows. */
const WINDOW_MS = 48 * 3_600_000;
const LIMIT = 12;

type Row = {
  proof_url: string;
  filled_at: string;
  mission_title: string | null;
  square_index: number;
  bingo_attempts:
    | { wallet: string; bingo_campaigns: { title: string; slug: string } | { title: string; slug: string }[] }
    | { wallet: string; bingo_campaigns: { title: string; slug: string } | { title: string; slug: string }[] }[];
};

const one = <T,>(x: T | T[]): T => (Array.isArray(x) ? x[0] : x);

/**
 * GET /api/feed — Home's "Today on Delulu": the latest kept Bingo days with their
 * photo, from players whose photos are public. One entry per player (their latest).
 */
export async function GET() {
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ items: [] }, { status: 503 });

  const { data, error } = await admin
    .from("bingo_squares")
    .select("proof_url, filled_at, mission_title, square_index, bingo_attempts!inner(wallet, bingo_campaigns!inner(title, slug))")
    .eq("status", "filled")
    .not("proof_url", "is", null)
    .gte("filled_at", new Date(Date.now() - WINDOW_MS).toISOString())
    .order("filled_at", { ascending: false })
    .limit(120);
  if (error) return NextResponse.json({ items: [], error: error.message }, { status: 500 });

  const rows = (data ?? []) as unknown as Row[];
  const wallets = [...new Set(rows.map((r) => one(r.bingo_attempts).wallet.toLowerCase()))];
  const [hidden, { data: profiles }] = await Promise.all([
    privatePhotoWallets(admin, wallets),
    admin.from("profiles").select("address, username, pfp_url").in("address", wallets),
  ]);
  const byWallet = new Map((profiles ?? []).map((p) => [String(p.address).toLowerCase(), p]));

  const seen = new Set<string>();
  const items: {
    wallet: string;
    username: string | null;
    pfpUrl: string | null;
    photoUrl: string;
    mission: string | null;
    day: number;
    bingoTitle: string;
    bingoSlug: string;
    at: string;
  }[] = [];
  for (const r of rows) {
    const attempt = one(r.bingo_attempts);
    const wallet = attempt.wallet.toLowerCase();
    if (hidden.has(wallet) || seen.has(wallet)) continue;
    const profile = byWallet.get(wallet);
    if (!profile?.username) continue; // only players with a profile
    seen.add(wallet);
    const campaign = one(attempt.bingo_campaigns);
    items.push({
      wallet,
      username: profile.username,
      pfpUrl: (profile.pfp_url as string | null) ?? null,
      photoUrl: r.proof_url,
      mission: r.mission_title,
      day: Number(r.square_index) + 1,
      bingoTitle: campaign.title,
      bingoSlug: campaign.slug,
      at: r.filled_at,
    });
    if (items.length >= LIMIT) break;
  }

  return NextResponse.json({ items }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } });
}
