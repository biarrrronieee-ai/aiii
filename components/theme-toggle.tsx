"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("dark");
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    const savedTheme = document.documentElement.dataset.theme;
    if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme);
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute(
      "content",
      nextTheme === "dark" ? "#0F1115" : "#F7F8FA",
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
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
      >
        {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        <span className="theme-toggle-label">{theme === "dark" ? "Light" : "Dark"}</span>
      </button>
      {saveError && <span className="theme-save-error" role="status">Theme changed, but couldn’t be saved on this device.</span>}
    </div>
  );
}
