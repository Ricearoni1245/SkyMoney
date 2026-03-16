import {
  createElement,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import {
  useQuery,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";
import { http } from "../api/http";

type SessionResponse = {
  ok: true;
  userId: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  updateNotice: {
    version: number;
    title: string;
    body: string;
  } | null;
};

type Options = Omit<UseQueryOptions<SessionResponse, Error>, "queryKey" | "queryFn">;

function useAuthSessionQuery(options?: Options) {
  return useQuery<SessionResponse, Error>({
    queryKey: ["auth", "session"],
    queryFn: async () =>
      http<SessionResponse>("/auth/session", { skipAuthRedirect: true }),
    // Keep session warm across route transitions to avoid duplicate auth calls.
    staleTime: 60_000,
    refetchOnMount: false,
    refetchOnReconnect: false,
    retry: false,
    ...options,
  });
}

const AuthSessionContext = createContext<UseQueryResult<SessionResponse, Error> | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const session = useAuthSessionQuery();
  return createElement(AuthSessionContext.Provider, { value: session }, children);
}

export function useAuthSession(options?: Options) {
  const contextSession = useContext(AuthSessionContext);
  if (contextSession) {
    return contextSession;
  }
  return useAuthSessionQuery(options);
}
