// Thin fetch wrapper: same-origin cookies, session-bound CSRF header, uniform error type.
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: { path: string; message: string }[] | unknown, public correlationId?: string) {
    super(message);
  }
}

let csrf: string | null = null;
export const setCsrf = (t: string | null) => { csrf = t; };

async function csrfToken(): Promise<string> {
  if (!csrf) {
    const r = await fetch("/api/v1/auth/csrf", { credentials: "include" });
    csrf = (await r.json()).csrfToken as string;
  }
  return csrf!;
}

// Demo mode (VITE_DEMO=1): a static, read-only build for public hosting. Reads come from pre-computed aggregate JSON.
export const DEMO = import.meta.env.VITE_DEMO === "1";
export const DEMO_ME: Me = { user: { id: "demo", email: "demo@example.test", displayName: "Demo viewer", role: "RESEARCHER" }, permissions: ["analytics.read"], csrfToken: "demo" };

function demoFile(path: string): string | null {
  const [p, q = ""] = path.split("?"); const sp = new URLSearchParams(q); const safe = (v: string | null) => (v ?? "").replace(/[^A-Za-z0-9._-]/g, "");
  if (p === "/analysis/overview") return "overview";
  if (p === "/analysis/options") return "options";
  if (p === "/analysis/results") return "results";
  if (p.startsWith("/analysis/results/")) return `result-${safe(p.slice(18))}`;
  if (p === "/analysis/reference-frequencies") return `reffreq-${safe(sp.get("gene"))}`;
  if (p === "/analysis/distribution") return `dist-${safe(sp.get("gene"))}-${safe(sp.get("medication"))}-${safe(sp.get("measure"))}`;
  return null;
}

async function demoApi<T>(method: string, path: string): Promise<T> {
  if (method === "GET" && path === "/auth/me") return DEMO_ME as T;
  const f = method === "GET" ? demoFile(path) : null;
  if (!f) throw new ApiError(403, "DEMO_MODE", "This is a read-only public demo. Run the project locally to submit or change data.");
  const res = await fetch(`${import.meta.env.BASE_URL}demo/${f}.json`);
  if (!res.ok) throw new ApiError(404, "NOT_IN_DEMO", "That view is not included in the demo snapshot.");
  return (await res.json()) as T;
}

export async function api<T = any>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown, retried = false): Promise<T> {
  if (DEMO) return demoApi<T>(method, path);
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["x-csrf-token"] = await csrfToken();
  const res = await fetch(`/api/v1${path}`, { method, headers, credentials: "include", body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error ?? {};
    if (res.status === 403 && e.code === "CSRF_INVALID" && !retried) { csrf = null; return api<T>(method, path, body, true); }
    throw new ApiError(res.status, e.code ?? "ERROR", e.message ?? `Request failed (${res.status})`, e.details, e.correlationId);
  }
  return data as T;
}

export const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : "";
};

export type Me = { user: { id: string; email: string; displayName: string; role: "SUPER_ADMIN" | "ADMIN" | "RESEARCHER" }; permissions: string[]; csrfToken: string };

export async function putBinary(path: string, blob: Blob): Promise<void> {
  const res = await fetch(`/api/v1${path}`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/octet-stream", "x-csrf-token": await csrfToken() }, body: blob });
  if (!res.ok) { const e = (await res.json().catch(() => ({}))).error ?? {}; throw new ApiError(res.status, e.code ?? "ERROR", e.message ?? "Upload failed", e.details, e.correlationId); }
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
