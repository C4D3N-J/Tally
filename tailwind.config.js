/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.js"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter var"', "Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        bg: "var(--bg)", "bg-2": "var(--bg-2)", panel: "var(--panel)", "panel-2": "var(--panel-2)",
        ink: "var(--ink)", "ink-2": "var(--ink-2)", "ink-3": "var(--ink-3)",
        accent: "var(--accent)", good: "var(--good)", warn: "var(--warn)", bad: "var(--bad)",
      },
    },
  },
  plugins: [],
};
