"use client";

import { usePathname } from "next/navigation";
import { FloatingChatWidget } from "@/components/floating-chat-widget";

export function FloatingSupportWidget({ enabled, authenticated }: { enabled: boolean; authenticated: boolean }) {
  const pathname = usePathname();
  const isEditorRoute = pathname === "/editor" || pathname.startsWith("/editor/")
    || pathname === "/studio" || pathname.startsWith("/studio/");

  if (isEditorRoute) return null;
  return <FloatingChatWidget enabled={enabled} authenticated={authenticated} />;
}
