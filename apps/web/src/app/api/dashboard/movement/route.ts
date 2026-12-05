import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { requirePlatformAdmin } from "@/lib/dashboard/require-platform-admin";
import { movementView } from "@/lib/movement/report";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  try {
    return NextResponse.json(await movementView(admin, null, { feed: true }));
  } catch (e) {
    console.error("[dashboard/movement]", e);
    return NextResponse.json({ error: "The board could not be loaded." }, { status: 500 });
  }
}

export async function POST() {
  return GET();
}
