// Builds apps/web/public/demo/*.json from a running local stack (aggregate, small-cell-suppressed analytics only).
// Usage: node --env-file=.env scripts/build-demo-snapshot.mjs   (stack on http://127.0.0.1:8080)
import { mkdirSync, writeFileSync } from "node:fs";
const BASE = process.env.BASE ?? "http://127.0.0.1:8080/api/v1";
const OUT = "apps/web/public/demo";
mkdirSync(OUT, { recursive: true });
let cookie = "", csrf = "";
async function call(method, path, body) {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie, ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.getSetCookie?.() ?? []; if (sc.length) cookie = sc.map((c) => c.split(";")[0]).join("; ");
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}`);
  return r.status === 204 ? null : r.json();
}
csrf = (await call("GET", "/auth/csrf")).csrfToken;
await call("POST", "/auth/login", { email: "admin@example.test", password: process.env.SEED_ADMIN_PASSWORD });
csrf = (await call("GET", "/auth/me")).csrfToken;
const save = (name, data) => writeFileSync(`${OUT}/${name}.json`, JSON.stringify(data));
const opts = await call("GET", "/analysis/options"); save("options", opts);
save("overview", await call("GET", "/analysis/overview"));
const genes = opts.genes?.map((g) => g.symbol ?? g) ?? ["CYP2C19", "CYP2D6"];
for (const g of genes) save(`reffreq-${g}`, await call("GET", `/analysis/reference-frequencies?gene=${g}`));
const meds = opts.medications?.map((m) => m.name ?? m) ?? [];
const measures = ["change", "baseline", "age", "dose", "adherence"];
let n = 0;
for (const g of genes) for (const m of meds) for (const me of measures) {
  try { save(`dist-${g}-${m}-${me}`, await call("GET", `/analysis/distribution?gene=${g}&medication=${m}&measure=${me}`)); n++; } catch (e) { console.warn("skip", g, m, me, e.message); }
}
const results = await call("GET", "/analysis/results"); save("results", results);
const list = results.data ?? [];
for (const r of Array.isArray(list) ? list : []) save(`result-${r.id}`, await call("GET", `/analysis/results/${r.id}`));
console.log({ genes, meds, distributions: n, results: Array.isArray(list) ? list.length : "?" });
