import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#f3f4f6",
        paper: "#0f1115",
        accent: "#8ca0af",
        primary: "#0084ff",
        muted: "#a0a5b0",
        line: "#262a33",
        panel: "#181b20",
        "studio-border": "#262a33",
      },
      boxShadow: {
        card: "0 16px 48px rgba(32, 29, 24, .07)",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Arial", "sans-serif"],
        display: ["var(--font-display)", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
export default config;
