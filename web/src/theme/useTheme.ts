import { useEffect, useState } from "react";

export type Theme = "dark" | "light" | "system";
const KEY = "theme";

function readTheme(): Theme {
  return (localStorage.getItem(KEY) as Theme) || "system";
}

function resolve(t: Theme) {
  if (t !== "system") return t;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => readTheme());

  useEffect(() => {
    const actual = resolve(theme);
    const root = document.documentElement;
    const body = document.body;
    // your styles.css uses :root (dark) + :root[data-theme="light"] for light
    if (actual === "dark") {
      root.setAttribute("data-theme", "dark");
      root.classList.add("dark");
      body.classList.add("dark");
      body.setAttribute("data-theme", "dark");
    } else {
      root.setAttribute("data-theme", "light");
      root.classList.remove("dark");
      body.classList.remove("dark");
      body.setAttribute("data-theme", "light");
    }
  }, [theme]);

  useEffect(() => {
    const sync = () => {
      const next = readTheme();
      setThemeState((prev) => (prev === next ? prev : next));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("theme-change", sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("theme-change", sync);
    };
  }, []);

  const setTheme = (next: Theme) => {
    localStorage.setItem(KEY, next);
    setThemeState(next);
    window.dispatchEvent(new Event("theme-change"));
  };

  return { theme, setTheme };
}
