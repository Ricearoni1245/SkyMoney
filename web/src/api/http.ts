// Lightweight fetch wrappers with sensible defaults

const BASE =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL) ||
  ""; // e.g. "http://localhost:8080" or proxy

type FetchOpts = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: any;
  query?: Record<string, string | number | boolean | undefined>;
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

async function http<T>(path: string, opts: FetchOpts = {}): Promise<T> {
  const { method = "GET", headers = {}, body, query } = opts;
  const url = `${BASE}${path}${toQS(query)}`;

  const res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      // The API defaults x-user-id if missing; add your own if you want:
      // "x-user-id": localStorage.getItem("userId") ?? "demo-user-1",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // Try to parse JSON either way
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const msg =
      (json && (json.message || json.error)) ||
      `${res.status} ${res.statusText}` ||
      "Request failed";
    throw new Error(msg);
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
