"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bell, Compass, LifeBuoy, Menu, MessageCircle, PenTool, Search, X } from "lucide-react";

export function MobileMenu({
  currentMode,
  authenticated,
  children,
}: {
  currentMode?: "studio" | "feed";
  authenticated: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const isEditorRoute = pathname === "/editor" || pathname.startsWith("/editor/")
    || pathname === "/studio" || pathname.startsWith("/studio/");

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className="mobile-menu-trigger"
        aria-label="Open navigation menu"
        aria-expanded={open}
        aria-controls="mobile-navigation-drawer"
        onClick={() => setOpen(true)}
      >
        <Menu size={21} />
      </button>
      {open && (
        <div className="mobile-menu-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <aside className="mobile-menu-drawer" id="mobile-navigation-drawer" role="dialog" aria-modal="true" aria-label="Main menu">
            <header className="mobile-menu-heading">
              <span>Navigation</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation menu"><X size={19} /></button>
            </header>
            <nav className="mobile-menu-links" aria-label="Mobile navigation">
              <Link href={authenticated ? "/dashboard" : "/try-studio"} className={currentMode === "studio" ? "active" : ""} onClick={() => setOpen(false)}><PenTool size={17} /><span>Studio <small>Create</small></span></Link>
              <Link href="/feed" className={currentMode === "feed" ? "active" : ""} onClick={() => setOpen(false)}><Compass size={17} /><span>Feed <small>Read</small></span></Link>
              <Link href="/creators" onClick={() => setOpen(false)}><Search size={17} /><span>Creators</span></Link>
              {authenticated && <Link href="/notifications" onClick={() => setOpen(false)}><Bell size={17} /><span>Notifications</span></Link>}
              {authenticated && <Link href="/messages" onClick={() => setOpen(false)}><MessageCircle size={17} /><span>Messages</span></Link>}
              {isEditorRoute && <Link href="/support" onClick={() => setOpen(false)}><LifeBuoy size={17} /><span>Support Chat</span></Link>}
            </nav>
            <div className="mobile-menu-account">{children}</div>
          </aside>
        </div>
      )}
    </>
  );
}
