import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!cronSecret || !supabaseUrl || !serviceRoleKey) {
    console.error("Scheduled publishing requires CRON_SECRET, Supabase URL, and service-role key");
    return NextResponse.json({ error: "Scheduled publishing is not configured." }, { status: 503 });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  const provided = Buffer.from(authorization);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: publishedCount, error } = await supabase.rpc("publish_due_chapters");
  if (error) {
    console.error("Scheduled chapter publishing failed", error);
    return NextResponse.json({ error: "Unable to publish scheduled chapters." }, { status: 500 });
  }

  return NextResponse.json({ published: publishedCount });
}
