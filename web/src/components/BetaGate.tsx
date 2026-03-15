import { type ReactNode, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getSiteAccessStatus } from "../api/siteAccess";

const STORAGE_KEY = "skymoney_beta_access";

type Props = {
  children: ReactNode;
};

export function BetaGate({ children }: Props) {
  const location = useLocation();
  const [hasAccess, setHasAccess] = useState<boolean | null>(null);
  const [isEnabled, setIsEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await getSiteAccessStatus();
        const unlocked = !!status.unlocked;
        if (!cancelled) {
          setIsEnabled(!!status.enabled);
          setHasAccess(!status.enabled || unlocked);
        }
        if (status.enabled && unlocked) {
          localStorage.setItem(STORAGE_KEY, "true");
        }
        if (status.enabled && !unlocked) {
          localStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        // Fallback for temporary API/network issues.
        const localFallback = localStorage.getItem(STORAGE_KEY) === "true";
        if (!cancelled) {
          setIsEnabled(true);
          setHasAccess(localFallback);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (location.pathname === "/beta") {
    return <>{children}</>;
  }

  if (hasAccess === null || isEnabled === null) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm muted">
        Checking access…
      </div>
    );
  }

  if (isEnabled && !hasAccess) {
    return <Navigate to="/beta" replace />;
  }

  return <>{children}</>;
}

export const betaAccessStorageKey = STORAGE_KEY;
