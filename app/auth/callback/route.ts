import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const inviteDestination = next && /^\/invite\/[A-Za-z0-9_-]{32,128}$/.test(next) ? next : null;
      const destination = next === "/settings" ? "/settings?recovery=1" : inviteDestination ?? "/dashboard";
      return NextResponse.redirect(`${origin}${destination}`);
    }
    if (next === "/settings") {
      return NextResponse.redirect(`${origin}/forgot-password?error=The%20password%20reset%20link%20is%20invalid%20or%20has%20expired`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=Unable%20to%20verify%20the%20link`);
}
