// Frontline Agency Standard v1 (docs/agency-standard-v1.md): shared by the Connector Kit and Frontline.
// Pure TypeScript, no runtime dependencies, so the Kit can run anywhere (Cloudflare, Node, Docker, Frontline).

export const STANDARD_VERSION = 1;
export const STANDARD_TIMEOUT_MS = 5000;

export type Seniority = "junior" | "mid" | "senior" | "lead" | "executive";
export type Availability = "immediately" | "1 month" | "3 months";
export type Level = "profile" | "checks" | "notes" | "identity";

export type Profile = {
  id: string;
  role_title: string;
  seniority: Seniority;
  skills: string[];
  location: string;
  remote_ok: boolean;
  availability: Availability;
  salary_min_eur: number | null;
  salary_max_eur: number | null;
  years_experience: number;
  summary: string;
  /** Optional: on-site, hybrid or relocation limits, e.g. "Hybrid in Munich, 2 days on site; won't relocate". */
  work_preference?: string;
  person_key?: string;
};

export type LevelFields = {
  profile: { agency_assessment: string; consented: boolean };
  checks: { recent_employers: string[] };
  notes: { recruiter_notes: string | null; cv_text: string | null };
  identity: { full_name: string | null; email: string | null; linkedin_url: string | null };
};

export type SearchQuery = {
  role?: string;
  skills?: string[];
  seniority?: string;
  location?: string;
  max_salary_eur?: number;
  availability?: string;
  limit?: number;
};

export type AgencyEvent = {
  event: "intro" | "hire";
  intro_ref: string;
  candidate_id: string;
  role_title: string;
  fee_protection_until: string | null;
  hired_on?: string | null;
};

export const PROFILE_FIELDS = [
  "id", "role_title", "seniority", "skills", "location", "remote_ok", "availability",
  "salary_min_eur", "salary_max_eur", "years_experience", "summary", "work_preference", "person_key",
] as const;

export const LEVEL_FIELDS: Record<Level, readonly string[]> = {
  profile: ["agency_assessment", "consented"],
  checks: ["recent_employers"],
  notes: ["recruiter_notes", "cv_text"],
  identity: ["full_name", "email", "linkedin_url"],
};

// Fields that must never appear in a search result or a level-"profile" answer.
export const PRIVATE_FIELDS = [
  "full_name", "name", "email", "contact_email", "phone", "linkedin", "linkedin_url",
  "recent_employers", "recruiter_notes", "cv_text",
];

const SENIORITY: Seniority[] = ["junior", "mid", "senior", "lead", "executive"];
const AVAILABILITY: Availability[] = ["immediately", "1 month", "3 months"];

// Contact details or links inside free text.
export const PII_TEXT = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|https?:\/\/|www\.|linkedin\.com|\+?\d[\d\s().-]{7,}\d/i;

export function hasPii(text: unknown): boolean {
  return typeof text === "string" && PII_TEXT.test(text);
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(str(v));
  return Number.isFinite(n) && str(v) !== "" ? n : null;
};

// Normalises any object to the public Profile shape, dropping every other field.
export function toProfile(c: Record<string, unknown>): Profile {
  const sen = str(c["seniority"]).toLowerCase();
  const av = str(c["availability"]).toLowerCase();
  const skills = Array.isArray(c["skills"]) ? c["skills"] : str(c["skills"]).split(/[,;]/);
  const p: Profile = {
    id: str(c["id"]),
    role_title: str(c["role_title"]),
    seniority: (SENIORITY.includes(sen as Seniority) ? sen : "mid") as Seniority,
    skills: skills.map((s) => str(s)).filter(Boolean),
    location: str(c["location"]),
    remote_ok: c["remote_ok"] === true || /^(true|yes|ja|1|y)$/i.test(str(c["remote_ok"])),
    availability: (AVAILABILITY.includes(av as Availability) ? av : "1 month") as Availability,
    salary_min_eur: num(c["salary_min_eur"]),
    salary_max_eur: num(c["salary_max_eur"]),
    years_experience: num(c["years_experience"]) ?? 0,
    summary: str(c["summary"]),
  };
  const wp = str(c["work_preference"]);
  if (wp) p.work_preference = wp.slice(0, 300);
  if (typeof c["person_key"] === "string" && /^[0-9a-f]{64}$/.test(c["person_key"])) p.person_key = c["person_key"];
  return p;
}

// Names of private fields found anywhere in a value (nested included).
export function findPrivateFields(value: unknown, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => findPrivateFields(v, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => {
      const here = `${path}${path ? "." : ""}${k}`;
      return [...(PRIVATE_FIELDS.includes(k.toLowerCase()) ? [here] : []), ...findPrivateFields(v, here)];
    });
  }
  return [];
}

// ---------- Conformance check (run by Frontline before an agency goes live and on "Test connection") ----------

export type Caller = (tool: string, args: Record<string, unknown>) => Promise<any>;

export type CheckResult = {
  ok: boolean;
  checks: { name: string; ok: boolean; detail?: string; ms?: number }[];
  candidates: number;
  problems: { id: string; row?: number; role_title?: string; problems: string[] }[];
};

async function timed<T>(fn: () => Promise<T>): Promise<{ v?: T; err?: string; ms: number }> {
  const t = Date.now();
  try {
    return { v: await fn(), ms: Date.now() - t };
  } catch (e) {
    return { err: e instanceof Error ? e.message : String(e), ms: Date.now() - t };
  }
}

// `call` = an authorised call; `callWithoutKey` (optional) = the same call without the key, which must fail.
export async function runConformance(call: Caller, callWithoutKey?: Caller): Promise<CheckResult> {
  const checks: CheckResult["checks"] = [];
  const add = (name: string, ok: boolean, detail?: string, ms?: number) =>
    checks.push({ name, ok, ...(detail ? { detail } : {}), ...(ms !== undefined ? { ms } : {}) });

  const d = await timed(() => call("describe", {}));
  add("describe answers with standard 1", !d.err && Number(d.v?.standard) === STANDARD_VERSION, d.err ?? (d.v ? `standard ${d.v.standard}` : "no answer"), d.ms);
  add("answers within 5 seconds", d.ms <= STANDARD_TIMEOUT_MS, undefined, d.ms);

  if (callWithoutKey) {
    const nk = await timed(() => callWithoutKey("describe", {}));
    add("rejects calls without the key", !!nk.err || nk.v == null, nk.err ? undefined : "answered without a key");
  }

  const s = await timed(() => call("search_candidates", { limit: 200 }));
  const list: any[] = Array.isArray(s.v?.candidates) ? s.v.candidates : [];
  add("search_candidates returns a list", !s.err && Array.isArray(s.v?.candidates), s.err, s.ms);
  const missing = list.filter((c) => !str(c?.id) || !str(c?.role_title)).length;
  add("every profile has id and role_title", missing === 0, missing ? `${missing} without` : undefined);
  const leaks = findPrivateFields(list, "search");
  const piiText = list.filter((c) => hasPii(c?.summary) || hasPii(c?.role_title)).map((c) => str(c?.id));
  add("search results contain no private fields", leaks.length === 0, leaks.slice(0, 5).join(", ") || undefined);
  add("summaries contain no contact details", piiText.length === 0, piiText.length ? `ids: ${piiText.slice(0, 5).join(", ")}` : undefined);

  const first = list.find((c) => str(c?.id));
  if (first) {
    const p = await timed(() => call("get_candidate", { id: str(first.id), level: "profile" }));
    const pLeaks = findPrivateFields(p.v ?? {}, "profile");
    add("get_candidate(profile) answers", !p.err && !!p.v && str(p.v.id) === str(first.id), p.err, p.ms);
    add("level profile holds no private fields", pLeaks.length === 0, pLeaks.join(", ") || undefined);
    const i = await timed(() => call("get_candidate", { id: str(first.id), level: "identity" }));
    add("get_candidate(identity) has email or LinkedIn", !i.err && !!(str(i.v?.email) || str(i.v?.linkedin_url)), i.err, i.ms);
  } else {
    add("has at least one candidate", false, "search returned no candidates");
  }

  const problems = Array.isArray(d.v?.problems) ? d.v.problems : [];
  return { ok: checks.every((c) => c.ok), checks, candidates: Number(d.v?.candidates ?? list.length) || list.length, problems };
}
