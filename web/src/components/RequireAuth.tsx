import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthSession } from "../hooks/useAuthSession";

type Props = { children: ReactNode };

export function RequireAuth({ children }: Props) {
  const location = useLocation();
  const session = useAuthSession();

  if (session.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm muted">
        Checking session…
      </div>
    );
  }

  if (session.isError) {
    const status = (session.error as any)?.status ?? 0;
    if (status === 401) {
      const next = encodeURIComponent(
        `${location.pathname}${location.search}`.replace(/^$/, "/")
      );
      return <Navigate to={`/login?next=${next}`} replace />;
    }
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-red-500">
        Unable to verify session. Try refreshing.
      </div>
    );
  }

  if (session.data && !session.data.emailVerified) {
    const next = encodeURIComponent(
      `${location.pathname}${location.search}`.replace(/^$/, "/")
    );
    return <Navigate to={`/verify?next=${next}`} replace />;
  }

  return <>{children}</>;
}
