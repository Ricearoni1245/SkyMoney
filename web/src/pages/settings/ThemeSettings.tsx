// web/src/pages/settings/ThemeSettings.tsx
import { useState, useEffect } from "react";
import { useToast } from "../../components/Toast";
import { useTheme } from "../../theme/useTheme";

type Theme = "light" | "dark" | "system";
type ColorScheme = "blue" | "green" | "purple" | "orange";

export default function ThemeSettings() {
  const { theme, setTheme } = useTheme();
  const [colorScheme, setColorScheme] = useState<ColorScheme>("blue");
  const { push } = useToast();

  // Load settings from localStorage on mount
  useEffect(() => {
    const savedColorScheme = localStorage.getItem("colorScheme") as ColorScheme;

    if (savedColorScheme) setColorScheme(savedColorScheme);
  }, []);

  // Apply color scheme changes
  useEffect(() => {
    const root = document.documentElement;
    
    // Remove existing color scheme classes
    root.classList.remove("scheme-blue", "scheme-green", "scheme-purple", "scheme-orange");
    
    // Add new color scheme class
    root.classList.add(`scheme-${colorScheme}`);
    
    // Save to localStorage
    localStorage.setItem("colorScheme", colorScheme);
  }, [colorScheme]);

  const handleResetSettings = () => {
    setTheme("system");
    setColorScheme("blue");
    localStorage.removeItem("theme");
    localStorage.removeItem("colorScheme");
    push("ok", "Theme settings reset to defaults");
  };

  return (
    <div className="space-y-6">
      {/* Theme Selection */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Theme</h3>
          <p className="settings-section-desc">Choose your preferred color mode.</p>
        </div>
        <div className="settings-theme-grid">
          <label className={`settings-theme-card ${theme === "light" ? "selected" : ""}`}>
            <input
              type="radio"
              name="theme"
              value="light"
              checked={theme === "light"}
              onChange={(e) => setTheme(e.target.value as Theme)}
              className="sr-only"
            />
            <div className="settings-theme-icon light" />
            <div className="settings-theme-info">
              <div className="settings-theme-label">Light</div>
              <div className="settings-theme-desc">Clean and bright</div>
            </div>
          </label>

          <label className={`settings-theme-card ${theme === "dark" ? "selected" : ""}`}>
            <input
              type="radio"
              name="theme"
              value="dark"
              checked={theme === "dark"}
              onChange={(e) => setTheme(e.target.value as Theme)}
              className="sr-only"
            />
            <div className="settings-theme-icon dark" />
            <div className="settings-theme-info">
              <div className="settings-theme-label">Dark</div>
              <div className="settings-theme-desc">Easy on the eyes</div>
            </div>
          </label>

          <label className={`settings-theme-card ${theme === "system" ? "selected" : ""}`}>
            <input
              type="radio"
              name="theme"
              value="system"
              checked={theme === "system"}
              onChange={(e) => setTheme(e.target.value as Theme)}
              className="sr-only"
            />
            <div className="settings-theme-icon system" />
            <div className="settings-theme-info">
              <div className="settings-theme-label">System</div>
              <div className="settings-theme-desc">Match your OS</div>
            </div>
          </label>
        </div>
      </section>

      {/* Color Scheme */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Color Scheme</h3>
          <p className="settings-section-desc">Pick an accent color for the app.</p>
        </div>
        <div className="settings-color-grid">
          {(["blue", "green", "purple", "orange"] as const).map((scheme) => (
            <label
              key={scheme}
              className={`settings-color-card ${colorScheme === scheme ? "selected" : ""}`}
            >
              <input
                type="radio"
                name="colorScheme"
                value={scheme}
                checked={colorScheme === scheme}
                onChange={(e) => setColorScheme(e.target.value as ColorScheme)}
                className="sr-only"
              />
              <div className={`settings-color-swatch ${scheme}`} />
              <div className="settings-color-label">{scheme}</div>
            </label>
          ))}
        </div>
      </section>

      {/* Reset */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Reset</h3>
          <p className="settings-section-desc">Theme settings are saved automatically as you make changes.</p>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={handleResetSettings}
        >
          Reset to Defaults
        </button>
      </section>
    </div>
  );
}
