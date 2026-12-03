import Link from "next/link";
import { ArrowUpRight, Bell, Compass, LayoutDashboard, LogIn, MessageCircle, PenTool, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions";
import { isSupabaseConfigured } from "@/lib/utils";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { FloatingSupportWidget } from "@/components/floating-support-widget";
import { MobileMenu } from "@/components/mobile-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import type { User } from "@supabase/supabase-js";

export async function SiteHeader({
  currentUser,
  showUnreadCounts = true,
  showSupportLink = true,
  currentMode,
}: {
  currentUser?: User | null;
  showUnreadCounts?: boolean;
  showSupportLink?: boolean;
  currentMode?: "studio" | "feed";
} = {}) {
  let user = currentUser ?? null;
  let unreadNotifications = 0;
  let unreadMessages = 0;
  let supabase: Awaited<ReturnType<typeof createClient>> | undefined;
  if (currentUser === undefined && isSupabaseConfigured()) {
    supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    user = data.user;
  }
  if (user && showUnreadCounts) {
    supabase ??= await createClient();
    const [notifications, messages] = await Promise.all([
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", user.id).is("read_at", null),
      supabase.from("direct_messages").select("id", { count: "exact", head: true }).eq("recipient_id", user.id).is("read_at", null),
    ]);
    if (notifications.error || messages.error) throw new Error("Unable to load your social notifications.");
    unreadNotifications = notifications.count ?? 0;
    unreadMessages = messages.count ?? 0;
  }

  return (
    <>
    <header className="site-header">
      <MobileMenu currentMode={currentMode} authenticated={Boolean(user)}>
        {user ? (
          <>
            <Link href="/dashboard" className="button button-quiet"><LayoutDashboard size={15} aria-hidden="true" />Workspace</Link>
            <Link href="/notifications" className="button button-quiet"><Bell size={15} aria-hidden="true" />Notifications</Link>
            <Link href="/messages" className="button button-quiet"><MessageCircle size={15} aria-hidden="true" />Messages</Link>
            <form action={signOut}><PendingSubmitButton className="button button-dark" pendingLabel="Signing out…">Sign out <ArrowUpRight size={15} /></PendingSubmitButton></form>
          </>
        ) : (
          <>
            <Link href="/login" className="button button-quiet"><LogIn size={15} aria-hidden="true" />Sign in</Link>
            <Link href="/signup" className="button button-dark">Create account <ArrowUpRight size={15} /></Link>
          </>
        )}
      </MobileMenu>
      <Link href="/" className="brand" aria-label="MangaManhwa Studio home">
        <span className="brand-mark"><PenTool size={17} strokeWidth={2.2} /></span>
        <span>MangaManhwa<span className="brand-light"> Studio</span></span>
      </Link>
      <nav className="header-nav" aria-label="Main navigation">
        <div className="mode-switcher" aria-label="Choose a mode">
          <Link href={user ? "/dashboard" : "/try-studio"} className={currentMode === "studio" ? "active" : ""} aria-current={currentMode === "studio" ? "page" : undefined}>
            <PenTool size={14} /><span>Studio <small>(Create)</small></span>
          </Link>
          <Link href="/feed" className={currentMode === "feed" ? "active" : ""} aria-current={currentMode === "feed" ? "page" : undefined}>
            <Compass size={14} /><span>Feed <small>(Read)</small></span>
          </Link>
        </div>
        <Link href="/creators" className="header-social-link" aria-label="Search creators">
          <Search size={17} /><span>Creators</span>
        </Link>
        {user ? (
          <>
            <Link href="/notifications" className="header-social-link" aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ""}`}>
              <span className="header-social-icon"><Bell size={17} />{unreadNotifications > 0 && <i>{unreadNotifications > 99 ? "99+" : unreadNotifications}</i>}</span><span>Notifications</span>
            </Link>
            <Link href="/messages" className="header-social-link" aria-label={`Messages${unreadMessages ? `, ${unreadMessages} unread` : ""}`}>
              <span className="header-social-icon"><MessageCircle size={17} />{unreadMessages > 0 && <i>{unreadMessages > 99 ? "99+" : unreadMessages}</i>}</span><span>Messages</span>
            </Link>
          </>
        ) : (
          <>
            <Link href="/#features">For creators</Link>
            <Link href="/#how-it-works">How it works</Link>
          </>
        )}
      </nav>
      <div className={`header-actions ${user ? "has-session" : ""}`}>
        {user ? (
          <>
            <Link href="/dashboard" className="button button-quiet"><LayoutDashboard size={15} aria-hidden="true" />Workspace</Link>
            <form action={signOut}><PendingSubmitButton className="button button-dark" pendingLabel="Signing out…">Sign out <ArrowUpRight size={15} /></PendingSubmitButton></form>
          </>
        ) : (
          <>
            <Link href="/login" className="button button-quiet"><LogIn size={15} aria-hidden="true" />Sign in</Link>
            <Link href="/signup" className="button button-dark">Create account <ArrowUpRight size={15} /></Link>
          </>
        )}
      </div>
      <ThemeToggle />
    </header>
    {showSupportLink && <FloatingSupportWidget enabled={Boolean(process.env.OPENAI_API_KEY)} authenticated={Boolean(user)} />}
    </>
  );
}
