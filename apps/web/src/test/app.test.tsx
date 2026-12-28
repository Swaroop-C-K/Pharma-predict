import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { AuthProvider } from "../auth";
import type { Me } from "../api";
import { buildPayload } from "../pages/Submit";
import { mergeByPhenotype } from "../pages/Analytics";
import { BoxPlot, ProportionBars, niceTicks, phenotypeColor } from "../charts";

const me = (role: Me["user"]["role"], permissions: string[]): Me => ({ user: { id: "u1", email: "x@example.test", displayName: "Test User", role }, permissions, csrfToken: "t" });
const RESEARCHER = me("RESEARCHER", ["participants.read", "analytics.read", "genetics.read"]);
const ADMIN = me("ADMIN", ["audit.read", "submissions.review", "participants.read", "participants.write", "analytics.read", "jobs.trigger", "genetics.read"]);

function mount(path: string, who: Me | null, fetchImpl?: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (fetchImpl ? fetchImpl(url, init) : json({}))));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><AuthProvider initial={who}><App /></AuthProvider></MemoryRouter></QueryClientProvider>);
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
afterEach(() => vi.unstubAllGlobals());

describe("page shell", () => {
  it("always shows the research-only banner", () => {
    mount("/", null);
    expect(screen.getByRole("note")).toHaveTextContent(/Research only/i);
    expect(screen.getByRole("note")).toHaveTextContent(/Not for diagnosis/i);
  });
});

describe("role-based routes (UX mirror of server checks)", () => {
  it("sends signed-out visitors to the sign-in page", () => {
    mount("/admin", null);
    expect(screen.getByRole("heading", { name: /staff sign in/i })).toBeInTheDocument();
  });
  it("tells a researcher the review queue is not available and does not call the review API", () => {
    mount("/admin", RESEARCHER);
    expect(screen.getByText(/not available for your role/i)).toBeInTheDocument();
    expect((fetch as any).mock.calls.some((c: any[]) => String(c[0]).includes("/admin/submissions"))).toBe(false);
  });
  it("hides staff navigation a role does not have", () => {
    mount("/", RESEARCHER);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav).toHaveTextContent("Analytics"); expect(nav).not.toHaveTextContent("Review"); expect(nav).not.toHaveTextContent("Audit log"); expect(nav).not.toHaveTextContent("Staff");
  });
  it("lets an admin reach the review queue", async () => {
    mount("/admin", ADMIN, () => json({ data: [], page: 1, pageSize: 25, total: 0, counts: { PENDING: 2 } }));
    expect(await screen.findByRole("heading", { name: /review queue/i })).toBeInTheDocument();
  });
});

describe("sign in", () => {
  it("shows the server's message when credentials are wrong", async () => {
    mount("/login", null, (url) => (url.includes("/auth/csrf") ? json({ csrfToken: "t" }) : json({ error: { code: "UNAUTHENTICATED", message: "Invalid email or password", correlationId: "abc" } }, 401)));
    await userEvent.type(screen.getByLabelText("Email"), "a@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
  });
});

const VOCAB = { diseases: ["Depression (demo vocabulary)"], medications: [{ drugName: "clopidogrel", drugClass: null }], consentVersions: ["SYNTHETIC-1.0"] };
describe("submission form", () => {
  it("shows every section A to F, warns against identifiers, and offers no free-text identity fields", async () => {
    mount("/submit", null, () => json(VOCAB));
    expect(await screen.findByRole("form", { name: /research data submission/i })).toBeInTheDocument();
    for (const l of ["A. Participant", "B. Diagnosis", "C. Treatment", "D. Response", "E. Genetic test (optional)", "F. Consent"]) expect(screen.getByText(l)).toBeInTheDocument();
    expect(screen.getByText(/never enter names, birth dates/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^name$/i)).toBeNull(); expect(screen.queryByLabelText(/date of birth/i)).toBeNull();
  });
  it("maps the server's field errors back onto the fields", async () => {
    mount("/submit", null, (url, init) => (init?.method === "POST" && url.endsWith("/submissions")
      ? json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed", details: [{ path: "participant.studyCode", message: "Required" }, { path: "consent.confirmed", message: "Consent must be confirmed" }] } }, 400)
      : url.includes("/auth/csrf") ? json({ csrfToken: "t" }) : json(VOCAB)));
    await screen.findByRole("form", { name: /research data submission/i });
    await userEvent.click(screen.getByRole("button", { name: /submit for review/i }));
    await waitFor(() => expect(screen.getAllByText("Required").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Consent must be confirmed").length).toBeGreaterThan(0);
  });
  it("shows the reference after a successful submission and explains it is not yet in the dataset", async () => {
    mount("/submit", null, (url, init) => (init?.method === "POST" && url.endsWith("/submissions") ? json({ reference: "SUB-20261227-ABCD1234", status: "RECEIVED" }, 201) : url.includes("/auth/csrf") ? json({ csrfToken: "t" }) : json(VOCAB)));
    await screen.findByRole("form", { name: /research data submission/i });
    await userEvent.click(screen.getByRole("button", { name: /submit for review/i }));
    expect(await screen.findByText("SUB-20261227-ABCD1234")).toBeInTheDocument();
    expect(screen.getByText(/not part of the research dataset until/i)).toBeInTheDocument();
  });
});

describe("payload building", () => {
  const base = { "participant.studyCode": " s1 ", "response.category": "IMPROVED", "response.adverse": "unassessed" };
  it("drops blanks and trims, and never adds identity fields", () => {
    const p: any = buildPayload({ ...base, "participant.age": "", "treatment.dose": "" }, [], "tok");
    expect(p.participant).toEqual({ studyCode: "s1" });
    expect(Object.keys(p.participant)).not.toEqual(expect.arrayContaining(["name", "dob", "address"]));
    expect(p.genetics).toBeUndefined(); expect(p.dataOrigin).toBe("SYNTHETIC");
  });
  it("keeps 'not assessed', 'assessed none' and 'present' apart", () => {
    expect((buildPayload(base, [], "t") as any).response.adverseEffects).toBeUndefined();
    expect((buildPayload({ ...base, "response.adverse": "none" }, [], "t") as any).response.adverseEffects).toEqual([]);
    expect((buildPayload({ ...base, "response.adverse": "present" }, [{ term: " rash ", severity: "mild" }, { term: " ", severity: "" }], "t") as any).response.adverseEffects).toEqual([{ term: "rash", severity: "mild" }]);
  });
  it("keeps 'unknown' distinct from 'no' for concomitant medications", () => {
    const t = (v: string) => (buildPayload({ ...base, "treatment.concomitant": v }, [], "t") as any).treatment.concomitantMedsRecorded;
    expect([t("yes"), t("no"), t("unknown"), t("")]).toEqual([true, false, null, undefined]);
  });
});

describe("home page and shared page chrome", () => {
  it("shows the hero, four platform tiles, and sends signed-out visitors to sign in for staff tiles", () => {
    mount("/", null);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/every genotype call shows what it could not see/i);
    for (const t of ["Submit data", "Review queue", "Genotypes", "Analytics"]) expect(screen.getByRole("heading", { name: t, level: 3 })).toBeInTheDocument();
    const tile = screen.getByRole("heading", { name: "Review queue", level: 3 }).closest("article")!;
    expect(tile.querySelector("a.btn.primary")).toHaveTextContent("Sign in");
    expect(screen.getByRole("heading", { name: "Submit data", level: 3 }).closest("article")!.querySelector("a.btn.primary")).toHaveTextContent("Open");
  });
  it("shows signed-in staff an Open button on tiles their role allows", () => {
    mount("/", RESEARCHER);
    const t = (n: string) => screen.getByRole("heading", { name: n, level: 3 }).closest("article")!.querySelector("a.btn.primary")!.textContent;
    expect([t("Analytics"), t("Genotypes"), t("Review queue")]).toEqual(["Open", "Open", "Sign in"]);
  });
  it("gives every page a breadcrumb inside the blue band", () => {
    mount("/login", null);
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(crumbs).toHaveTextContent("Home"); expect(crumbs).toHaveTextContent("Staff sign in");
    expect(crumbs.querySelector("[aria-current='page']")).toBeInTheDocument();
  });
  it("offers circular jump buttons for form sections A to F", async () => {
    mount("/submit", null, () => json(VOCAB));
    const group = await screen.findByRole("group", { name: /form sections/i });
    expect([...group.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#sec-a", "#sec-b", "#sec-c", "#sec-d", "#sec-e", "#sec-f"]);
    for (const l of ["a", "b", "c", "d", "e", "f"]) expect(document.getElementById(`sec-${l}`)).toBeInTheDocument();
  });
});

describe("light and dark theme switch", () => {
  afterEach(() => { document.documentElement.removeAttribute("data-theme"); localStorage.clear(); });
  it("offers system, light and dark, with the current one marked", () => {
    mount("/", null);
    const group = screen.getByRole("radiogroup", { name: /colour theme/i });
    const radios = [...group.querySelectorAll("[role=radio]")];
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual(["Match my device", "Light theme", "Dark theme"]);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
  });
  it("applies and remembers a dark choice, then a light one, then returns to the device setting", async () => {
    mount("/", null);
    await userEvent.click(screen.getByRole("radio", { name: "Dark theme" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("pgx-theme")).toBe("dark");
    expect(screen.getByRole("radio", { name: "Dark theme" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: "Light theme" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    await userEvent.click(screen.getByRole("radio", { name: "Match my device" }));
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem("pgx-theme")).toBeNull();
  });
  it("starts from a saved choice", () => {
    localStorage.setItem("pgx-theme", "dark");
    mount("/", null);
    expect(screen.getByRole("radio", { name: "Dark theme" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("box plot", () => {
  const G = [
    { group: "CYP2C19 Normal Metabolizer", n: 36, min: -12.9, q1: -9.3, median: -6.7, q3: -0.3, max: 3.6, whiskerLow: -12.9, whiskerHigh: 3.6, outliers: [] },
    { group: "CYP2C19 Poor Metabolizer", n: 7, min: -10.6, q1: -1.1, median: 0.6, q3: 1.3, max: 2.4, whiskerLow: -1.5, whiskerHigh: 2.4, outliers: [-10.6] },
  ];
  it("draws one box per group, one dot per outlier, and a dashed stem only where outliers exist", () => {
    const { container } = render(<BoxPlot groups={G} yLabel="Change in score" label="test box plot" />);
    expect(container.querySelectorAll("rect.bp-box")).toHaveLength(2);
    expect(container.querySelectorAll("circle.bp-outlier")).toHaveLength(1);
    expect(container.querySelectorAll(".bp-dash")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "test box plot" })).toBeInTheDocument();
    expect(container.textContent).toContain("n = 36"); expect(container.textContent).toContain("Poor");
  });
  it("places the median line inside its box and higher values higher up the chart", () => {
    const { container } = render(<BoxPlot groups={G} yLabel="y" label="t" />);
    const box = container.querySelector("rect.bp-box")!, med = container.querySelector("line.bp-median")!;
    const top = Number(box.getAttribute("y")), bottom = top + Number(box.getAttribute("height")), my = Number(med.getAttribute("y1"));
    expect(my).toBeGreaterThan(top); expect(my).toBeLessThan(bottom);
    const meds = [...container.querySelectorAll("line.bp-median")].map((l) => Number(l.getAttribute("y1")));
    expect(meds[1]).toBeLessThan(meds[0]); // Poor median (0.6) is above Normal median (-6.7), so a smaller y
  });
  it("says so instead of drawing an empty chart", () => {
    render(<BoxPlot groups={[]} yLabel="y" label="t" />);
    expect(screen.getByText(/no group has enough people/i)).toBeInTheDocument();
  });
  it("chooses round axis ticks that cover the data", () => {
    const t = niceTicks(-13.4, 4.4);
    expect(t.every((v, i) => i === 0 || v > t[i - 1])).toBe(true);
    expect(t[0]).toBeLessThanOrEqual(-10); expect(t[t.length - 1]).toBeGreaterThanOrEqual(0);
    expect(niceTicks(0, 1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });
});

describe("charts", () => {
  it("merges HIGH and LIMITED rows into one bar per phenotype and keeps masking honest", () => {
    const m = mergeByPhenotype([{ phenotype: "Normal", n: 10 }, { phenotype: "Normal", n: 7 }, { phenotype: "Poor", n: "<5" }, { phenotype: "Rapid", n: "<5" }, { phenotype: "Rapid", n: 12 }]);
    expect(m).toEqual([{ name: "Normal", n: 17 }, { name: "Poor", n: "<5" }, { name: "Rapid", n: 12 }]);
  });
  it("colours each metabolizer phenotype distinctly and never mistakes Ultrarapid for Rapid", () => {
    const names = ["CYP2C19 Ultrarapid Metabolizer", "CYP2C19 Rapid Metabolizer", "CYP2C19 Normal Metabolizer", "CYP2C19 Intermediate Metabolizer", "CYP2C19 Poor Metabolizer"];
    const colours = names.map(phenotypeColor);
    expect(new Set(colours).size).toBe(5);
    expect(phenotypeColor("CYP2C19 Ultrarapid Metabolizer")).toBe("var(--ph-ultra)");
    expect(phenotypeColor("something else")).toBe("var(--ph-unres)");
  });
  it("does not draw groups whose cells were masked", () => {
    render(<ProportionBars label="x" groups={[{ group: "G Poor Metabolizer", n: 7, proportion: null, ci95: null }]} />);
    expect(screen.getByText(/no group has enough data/i)).toBeInTheDocument();
  });
});
