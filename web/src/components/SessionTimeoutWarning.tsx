import { useSessionTimeout } from "../hooks/useSessionTimeout";

export function SessionTimeoutWarning() {
  const { state, timeRemaining, extendSession, logout } = useSessionTimeout();

  if (state !== "warning") {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-[--color-panel] border border-[--color-border] rounded-xl p-6 max-w-md mx-4 shadow-2xl">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold">Session Expiring Soon</h2>
          </div>
          
          <p className="text-sm muted">
            Your session will expire in <strong className="text-amber-500">{timeRemaining} minute{timeRemaining !== 1 ? "s" : ""}</strong> due to inactivity.
          </p>
          
          <p className="text-sm muted">
            Would you like to stay logged in?
          </p>
          
          <div className="flex gap-3 pt-2">
            <button
              className="btn flex-1"
              onClick={extendSession}
            >
              Stay Logged In
            </button>
            <button
              className="btn bg-red-500/10 border-red-500/40 text-red-200 hover:bg-red-500/20 flex-1"
              onClick={logout}
            >
              Log Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
