import Link from "next/link";
import { ArrowUpRight, PenTool } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions";
import { isSupabaseConfigured } from "@/lib/utils";

export async function SiteHeader() {
  let user = null;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    user = data.user;
  }

  return (
    <header className="site-header">
      <Link href="/" className="brand" aria-label="MangaManhwa Studio home">
        <span className="brand-mark"><PenTool size={17} strokeWidth={2.2} /></span>
        <span>MangaManhwa<span className="brand-light"> Studio</span></span>
      </Link>
      <nav className="header-nav" aria-label="Main navigation">
        <Link href="/feed">Discover</Link>
        <Link href="/#features">For creators</Link>
        <Link href="/#how-it-works">How it works</Link>
      </nav>
      <div className="header-actions">
        {user ? (
          <>
            <Link href="/dashboard" className="button button-quiet">Workspace</Link>
            <form action={signOut}><button className="button button-dark" type="submit">Sign out <ArrowUpRight size={15} /></button></form>
          </>
        ) : (
          <>
            <Link href="/login" className="button button-quiet">Sign in</Link>
            <Link href="/signup" className="button button-dark">Create account <ArrowUpRight size={15} /></Link>
          </>
        )}
      </div>
    </header>
  );
}
