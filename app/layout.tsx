import type { Metadata } from "next";
import type { Viewport } from "next";
import { Inter, DM_Serif_Display, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import { PwaRuntime } from "@/components/pwa-runtime";
import { PwaAppShell } from "@/components/pwa-app-shell";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const display = DM_Serif_Display({ subsets: ["latin"], weight: "400", variable: "--font-display" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "MangaManhwa Studio — Make stories worth turning pages for",
  description: "A thoughtful workspace for writing, drawing, and sharing original manga and manhwa.",
  applicationName: "MangaManhwa Studio",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Manga Studio",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#FAF8F5",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${display.variable} ${mono.variable}`}>
        <Script id="theme-initializer" strategy="beforeInteractive">
          {`(() => { let theme; try { const saved = localStorage.getItem("mangamanhwa-theme"); theme = saved === "light" || saved === "dark" ? saved : null; } catch {} theme ||= window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; const root = document.documentElement; root.dataset.theme = theme; root.classList.toggle("dark", theme === "dark"); const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", theme === "dark" ? "#0D0F12" : "#FAF8F5"); })();`}
        </Script>
        <PwaAppShell>{children}</PwaAppShell>
        <PwaRuntime />
      </body>
    </html>
  );
}
