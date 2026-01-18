// Lightweight fetch wrappers with sensible defaults

const BASE =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL) ||
  "/api"; // default to proxy prefix when no explicit API URL

type FetchOpts = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: any;
  query?: Record<string, string | number | boolean | undefined>;
  skipAuthRedirect?: boolean;
};

function toQS(q?: FetchOpts["query"]) {
  if (!q) return "";
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === "") continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

function getCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const cookies = document.cookie.split(";").map((cookie) => cookie.trim());
  for (const entry of cookies) {
    if (!entry) continue;
    const [key, ...rest] = entry.split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return undefined;
}

export async function http<T>(path: string, opts: FetchOpts = {}): Promise<T> {
  const {
    method = "GET",
    headers = {},
    body,
    query,
    skipAuthRedirect = false,
  } = opts;
  const url = `${BASE}${path}${toQS(query)}`;

  const hasBody = body !== undefined;
  const requestHeaders: Record<string, string> = { ...headers };
  
  // Only set Content-Type header if we have a body to send
  if (hasBody) {
    requestHeaders["Content-Type"] = "application/json";
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrfToken = getCookie("csrf");
    if (csrfToken && !requestHeaders["x-csrf-token"]) {
      requestHeaders["x-csrf-token"] = csrfToken;
    }
  }

  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: requestHeaders,
    body: hasBody ? JSON.stringify(body) : undefined,
  });

  // Try to parse JSON either way
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;

  if (!res.ok) {
    if (
      res.status === 401 &&
      !skipAuthRedirect &&
      typeof window !== "undefined"
    ) {
      const next = `${window.location.pathname}${window.location.search}`;
      const encoded = encodeURIComponent(next);
      const dest =
        encoded && encoded !== "%2F" ? `/login?next=${encoded}` : "/login";
      window.location.assign(dest);
    }

    const msg =
      (json && (json.message || json.error)) ||
      `${res.status} ${res.statusText}` ||
      "Request failed";
    const err = new Error(msg) as Error & {
      status?: number;
      code?: string;
      data?: any;
      overdraftAmount?: number;
      categoryName?: string;
      currentBalance?: number;
      availableBudget?: number;
      shortage?: number;
    };
    err.status = res.status;
    if (json && typeof json === "object") {
      const payload = json as any;
      if (payload.code) err.code = payload.code;
      err.data = payload;
      if (payload.overdraftAmount !== undefined) err.overdraftAmount = payload.overdraftAmount;
      if (payload.categoryName !== undefined) err.categoryName = payload.categoryName;
      if (payload.currentBalance !== undefined) err.currentBalance = payload.currentBalance;
      if (payload.availableBudget !== undefined) err.availableBudget = payload.availableBudget;
      if (payload.shortage !== undefined) err.shortage = payload.shortage;
    }
    throw err;
  }
  return json as T;
}

export async function apiGet<T>(path: string, query?: FetchOpts["query"]) {
  return http<T>(path, { method: "GET", query });
}
export async function apiPost<T>(path: string, body?: any) {
  return http<T>(path, { method: "POST", body });
}
export async function apiPatch<T>(path: string, body?: any) {
  return http<T>(path, { method: "PATCH", body });
}
export async function apiDelete<T>(path: string) {
  return http<T>(path, { method: "DELETE" });
}
