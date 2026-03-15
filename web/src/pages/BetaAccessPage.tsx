import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { betaAccessStorageKey } from "../components/BetaGate";
import { getSiteAccessStatus, lockSiteAccess, unlockSiteAccess } from "../api/siteAccess";

export default function BetaAccessPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);

  const [isUnlocked, setIsUnlocked] = useState(
    localStorage.getItem(betaAccessStorageKey) === "true"
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await getSiteAccessStatus();
        if (!cancelled) setEnabled(!!status.enabled);
      } catch {
        if (!cancelled) setEnabled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setError("");
    if (!code.trim()) return;
    setLoading(true);
    try {
      const result = await unlockSiteAccess(code.trim());
      if (!result.unlocked) {
        setError("That code doesn’t match. Please try again.");
        return;
      }
      localStorage.setItem(betaAccessStorageKey, "true");
      setIsUnlocked(true);
      navigate("/login", { replace: true });
    } catch (err: any) {
      setError(err?.message ?? "Unable to unlock access right now.");
    } finally {
      setLoading(false);
    }
  };

  const handleClearAccess = async () => {
    localStorage.removeItem(betaAccessStorageKey);
    setIsUnlocked(false);
    try {
      await lockSiteAccess();
    } catch {
      // noop
    }
  };

  return (
    <div className="min-h-screen bg-[--color-bg] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl card p-8 sm:p-10">
        <div className="space-y-3">
          <div className="text-xs uppercase tracking-[0.2em] muted">
            Under construction
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold">
            SkyMoney maintenance mode
          </h1>
          <p className="muted">
            Public access is temporarily paused while we ship updates. Enter
            your maintenance access code to continue testing. If you need
            access, reach out to{" "}
            <a
              href="https://jodyholt.com"
              target="_blank"
              rel="noreferrer"
              className="text-[--color-accent] font-medium hover:underline"
            >
              Jody
            </a>{" "}
            for access.
          </p>
          {enabled === false && (
            <p className="text-sm text-emerald-500">
              Maintenance mode is currently disabled.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">
            Access code
            <div className="mt-2">
              <input
                type="text"
                className="input w-full"
                value={code}
                onChange={(event) => {
                  setTouched(true);
                  setError("");
                  setCode(event.target.value);
                }}
                placeholder="Enter your code"
                autoComplete="off"
              />
            </div>
          </label>

          {touched && code.length > 0 && !!error && (
            <div className="text-sm text-red-500">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn primary w-full"
            disabled={!code.trim() || loading}
          >
            {loading ? "Checking…" : "Continue"}
          </button>

          {isUnlocked && (
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                className="btn w-full"
                onClick={() => navigate("/login")}
              >
                I already have access
              </button>
              <button
                type="button"
                className="btn w-full"
                onClick={handleClearAccess}
              >
                Clear local access
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
