"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, CircleUserRound, Compass, LogIn, MessageCircle, PenTool, Plus, UserRound, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { signOut } from "@/app/actions";
import { createClient } from "@/lib/supabase/browser";
import { isSupabaseConfigured } from "@/lib/utils";
import { pwaSnackbarEventName } from "@/lib/pwa-notifications";
import { ThemeToggle } from "@/components/theme-toggle";

const destinations = [
  { label: "Studio", href: "/try-studio", icon: PenTool, matches: (path: string) => path === "/" || path.startsWith("/try-studio") || path.startsWith("/studio") || path.startsWith("/dashboard") },
  { label: "Feed", href: "/feed", icon: BookOpen, matches: (path: string) => path.startsWith("/feed") || path.startsWith("/read") },
  { label: "Messages", href: "/messages", icon: MessageCircle, matches: (path: string) => path.startsWith("/messages") },
  { label: "Profile", href: "/settings", icon: UserRound, matches: (path: string) => path.startsWith("/creators") || path.startsWith("/settings") || path.startsWith("/notifications") },
];

function titleForPath(path: string) {
  if (path === "/") return "Studio";
  if (path.startsWith("/studio") || path.startsWith("/try-studio")) return "Studio";
  if (path.startsWith("/feed") || path.startsWith("/read")) return "Discover";
  if (path.startsWith("/creators")) return "Creators";
  if (path.startsWith("/dashboard")) return "Your projects";
  if (path.startsWith("/settings")) return "Profile";
  if (path.startsWith("/messages")) return "Messages";
  if (path.startsWith("/notifications")) return "Notifications";
  if (path.startsWith("/support")) return "Support";
  if (path.startsWith("/admin")) return "Admin";
  if (path.startsWith("/community-guidelines")) return "Guidelines";
  if (path.startsWith("/login") || path.startsWith("/signup")) return "Welcome";
  return "MangaManhwa";
}

export function PwaAppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [accountOpen, setAccountOpen] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (active) {
        setAuthError(Boolean(error));
        if (!error) setAuthenticated(Boolean(data.user));
      }
    }).catch(() => {
      if (active) setAuthError(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthenticated(Boolean(session?.user));
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => setAccountOpen(false), [pathname]);

  useEffect(() => {
    let timer: number | undefined;
    const handleSnackbar = (event: Event) => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "string") return;
      setSnackbarMessage(event.detail);
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => setSnackbarMessage(""), 2400);
    };
    window.addEventListener(pwaSnackbarEventName(), handleSnackbar);
    return () => {
      window.removeEventListener(pwaSnackbarEventName(), handleSnackbar);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  const mode = pathname.startsWith("/feed") || pathname.startsWith("/read")
    ? "feed"
    : pathname.startsWith("/messages")
      ? "messages"
      : "studio";
  const studioHref = pathname.startsWith("/studio/") ? pathname : authenticated ? "/dashboard" : "/try-studio";
  const studioLabel = pathname.startsWith("/dashboard") ? "Open Sandbox" : pathname.startsWith("/studio/") ? "Open Studio" : "Create page";

  return (
    <div className={`pwa-app-shell${pathname.startsWith("/read/") ? " pwa-reader-mode" : ""}`} data-mode={mode}>
      <header className="pwa-top-app-bar">
        <Link className="pwa-brand-mark" href="/" aria-label="MangaManhwa Studio home"><PenTool size={19} /></Link>
        <strong>{titleForPath(pathname)}</strong>
        <button type="button" className="pwa-account-button" onClick={() => setAccountOpen((open) => !open)} aria-label={accountOpen ? "Close account menu" : "Open account menu"} aria-expanded={accountOpen}>
          {accountOpen ? <X size={20} /> : <CircleUserRound size={20} />}
        </button>
        <ThemeToggle />
      </header>
      {accountOpen && (
        <nav className="pwa-account-menu" aria-label="Account navigation">
          {authError && <p role="status">Account status is unavailable. Try again when online.</p>}
          {authenticated ? (
            <>
              <p>Cloud workspace connected</p>
              <Link href="/dashboard">My projects</Link>
              <Link href="/notifications">Notifications</Link>
              <Link href="/messages">Messages</Link>
              <Link href="/settings">Profile settings</Link>
              <form action={signOut}><button type="submit">Sign out</button></form>
            </>
          ) : (
            <>
              <p>Sandbox drafts stay on this device</p>
              <Link href="/login"><LogIn size={16} />Sign in</Link>
              <Link href="/signup"><UserRound size={16} />Create account</Link>
              <Link href="/dashboard">My projects</Link>
            </>
          )}
        </nav>
      )}
      <nav className="pwa-navigation-rail" aria-label="Primary navigation">
        {destinations.map(({ label, href, icon: Icon, matches }) => {
          const active = matches(pathname);
          const target = label === "Studio" ? studioHref : label === "Profile" && !authenticated ? "/login" : href;
          return (
            <Link key={label} href={target} className={active ? "active" : ""} aria-current={active ? "page" : undefined} aria-label={label} title={label}>
              <span className="pwa-rail-indicator"><Icon size={21} strokeWidth={active ? 2.2 : 1.8} /></span>
              <span>{label}</span>
            </Link>
          );
        })}
        <Link className="pwa-rail-new" href={authenticated ? "/dashboard" : "/try-studio"} aria-label="New project" title="New project"><Plus size={19} /><span>New</span></Link>
        <div className="pwa-rail-theme"><ThemeToggle /></div>
      </nav>
      <aside className="pwa-context-drawer" aria-label={`${mode} workspace navigation`}>
        {mode === "studio" ? (
          <>
            <span className="pwa-drawer-eyebrow">Creator workspace</span>
            <h2>Make something</h2>
            <Link href={authenticated ? "/dashboard" : "/try-studio"}><PenTool size={17} />Your projects</Link>
            <Link href="/try-studio"><Plus size={17} />Start a new page</Link>
            <div className="pwa-drawer-note"><strong>Studio</strong><span>Script, panels, dialogue, and artwork in one workspace.</span></div>
          </>
        ) : mode === "feed" ? (
          <>
            <span className="pwa-drawer-eyebrow">Discover</span>
            <h2>Reading room</h2>
            <Link href="/feed"><Compass size={17} />For you</Link>
            <Link href="/creators"><UserRound size={17} />Creators</Link>
            <div className="pwa-drawer-section"><span>Explore genres</span>{["Fantasy", "Action", "Romance", "Drama"].map((genre) => <Link key={genre} href={`/feed?genre=${encodeURIComponent(genre)}`}>{genre}</Link>)}</div>
          </>
        ) : (
          <>
            <span className="pwa-drawer-eyebrow">Community</span>
            <h2>Your inbox</h2>
            <Link href="/messages"><MessageCircle size={17} />All messages</Link>
            <Link href="/creators"><UserRound size={17} />Find creators</Link>
            <div className="pwa-drawer-note"><strong>Private conversations</strong><span>Collaborate and share page previews with creators you connect with.</span></div>
          </>
        )}
      </aside>
      <div className="pwa-content">{children}</div>
      {snackbarMessage && <div className="pwa-snackbar" role="status">{snackbarMessage}</div>}
      <Link className="pwa-fab" href={studioHref}><PenTool size={18} /><span>{studioLabel}</span></Link>
      <nav className="pwa-navigation-bar" aria-label="Main navigation">
        {destinations.map(({ label, href, icon: Icon, matches }) => {
          const active = matches(pathname);
          const target = label === "Studio" ? studioHref : label === "Profile" && !authenticated ? "/login" : href;
          const navLabel = label === "Studio" ? "Home" : label;
          return (
            <Link key={label} href={target} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
              <span className="pwa-nav-indicator"><Icon size={20} strokeWidth={active ? 2.2 : 1.8} /></span>
              <span>{navLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
