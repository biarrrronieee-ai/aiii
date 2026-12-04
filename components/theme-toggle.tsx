"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const currentTheme = root.dataset.theme === "light" || root.dataset.theme === "dark"
      ? root.dataset.theme
      : root.classList.contains("dark") ? "dark" : "light";
    setTheme(currentTheme);
    const handleThemeChange = (event: Event) => {
      if (event instanceof CustomEvent && (event.detail === "light" || event.detail === "dark")) {
        setTheme(event.detail);
      }
    };
    window.addEventListener("mangamanhwa:theme-change", handleThemeChange);
    return () => window.removeEventListener("mangamanhwa:theme-change", handleThemeChange);
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.dataset.theme = nextTheme;
    root.classList.toggle("dark", nextTheme === "dark");
    window.dispatchEvent(new CustomEvent("mangamanhwa:theme-change", { detail: nextTheme }));
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute(
      "content",
      nextTheme === "dark" ? "#0D0F12" : "#FAF8F5",
    );
    setTheme(nextTheme);

    try {
      window.localStorage.setItem("mangamanhwa-theme", nextTheme);
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }

  return (
    <div className="theme-control">
      <button
        type="button"
        className="theme-toggle"
        onClick={toggleTheme}
        aria-label={theme ? `Switch to ${theme === "dark" ? "light" : "dark"} theme` : "Change color theme"}
        title={theme ? `Switch to ${theme === "dark" ? "light" : "dark"} theme` : "Change color theme"}
      >
        {theme === "dark" ? <Sun size={17} /> : theme === "light" ? <Moon size={17} /> : null}
        <span className="theme-toggle-label">{theme === "dark" ? "Light" : theme === "light" ? "Dark" : "Theme"}</span>
      </button>
      {saveError && <span className="theme-save-error" role="status">Theme changed, but couldn’t be saved on this device.</span>}
    </div>
  );
}
