import { useEffect, useRef, useState, useCallback } from "react";
import { apiPost } from "../api/http";

const TIMEOUT_MINUTES = 30; // Should match backend SESSION_TIMEOUT_MINUTES
const WARNING_MINUTES = 5; // Show warning 5 minutes before timeout
const ACTIVITY_THROTTLE_MS = 60_000; // Only refresh once per minute max

type SessionState = "active" | "warning" | "expired";

export function useSessionTimeout() {
  const [state, setState] = useState<SessionState>("active");
  const [timeRemaining, setTimeRemaining] = useState<number>(TIMEOUT_MINUTES);
  const lastActivityRef = useRef<number>(Date.now());
  const lastRefreshRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);

  const refreshSession = useCallback(async () => {
    const now = Date.now();
    
    // Throttle refresh calls
    if (now - lastRefreshRef.current < ACTIVITY_THROTTLE_MS) {
      return;
    }

    try {
      await apiPost("/auth/refresh");
      lastRefreshRef.current = now;
      lastActivityRef.current = now;
      setState("active");
      setTimeRemaining(TIMEOUT_MINUTES);
    } catch (error) {
      console.error("Failed to refresh session:", error);
      setState("expired");
    }
  }, []);

  const handleActivity = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    
    // If in warning state and user is active, refresh the session
    if (state === "warning") {
      refreshSession();
    }
  }, [state, refreshSession]);

  const extendSession = useCallback(() => {
    refreshSession();
  }, [refreshSession]);

  const logout = useCallback(async () => {
    try {
      await apiPost("/auth/logout");
    } finally {
      window.location.href = "/login";
    }
  }, []);

  useEffect(() => {
    // Track user activity
    const events = ["mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((event) => {
      window.addEventListener(event, handleActivity, { passive: true });
    });

    // Check session status every 30 seconds
    const checkSession = () => {
      const now = Date.now();
      const elapsed = now - lastActivityRef.current;
      const elapsedMinutes = Math.floor(elapsed / 60_000);
      const remaining = TIMEOUT_MINUTES - elapsedMinutes;

      setTimeRemaining(remaining);

      if (remaining <= 0) {
        setState("expired");
        logout();
      } else if (remaining <= WARNING_MINUTES) {
        setState("warning");
      } else {
        setState("active");
      }
    };

    timerRef.current = setInterval(checkSession, 30_000);
    checkSession(); // Run immediately

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [handleActivity, logout]);

  return {
    state,
    timeRemaining,
    extendSession,
    logout,
  };
}
