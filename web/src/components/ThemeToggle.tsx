import { useTheme } from "../theme/useTheme";

export default function ThemeToggle({ size = "md" }: { size?: "sm" | "md" }) {
  const { theme, setTheme } = useTheme();
  const opts: Array<"dark" | "light" | "system"> = ["dark", "light", "system"];
  const base =
    size === "sm"
      ? "text-[11px] px-2 py-1 rounded-lg"
      : "text-xs px-2 py-1 rounded-xl";

  return (
    <div className={"inline-flex items-center gap-1 border bg-[--color-panel] " + base}>
      {opts.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => setTheme(opt)}
          aria-pressed={theme === opt}
          className={
            base +
            " transition " +
            (theme === opt ? "bg-[--color-ink] text-[--color-bg]" : "hover:bg-[--color-ink]/10")
          }
        >
          {opt}
        </button>
      ))}
    </div>
  );
}
