export type ApiError = { status: number; message: string };

const base = "/api";
const KEY = "skymoney:userId";

export function getUserId(): string {
  let id = localStorage.getItem(KEY);
  if (!id) { id = "1"; localStorage.setItem(KEY, id); }
  return id;
}
export function setUserId(id: string) {
  localStorage.setItem(KEY, String(id || "1"));
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    headers: { "Content-Type": "application/json", "x-user-id": getUserId(), ...(init?.headers || {}) },
    ...init
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw { status: res.status, message: data?.message || res.statusText } as ApiError;
  return data as T;
}

export const api = {
  get:  <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
};