// Turns rows from any table-like tool (Google Sheet, Notion, Airtable, a JSON feed) into Kit rows.
// Column names are matched loosely ("Role", "Title" and "role_title" all work); an agency can map its own
// column names in the Kit config. Unknown columns are ignored.

export type KitRow = {
  id: string;
  role_title: string;
  seniority: string;
  skills: string[];
  location: string;
  remote_ok: boolean;
  availability: string;
  salary_min_eur: number | null;
  salary_max_eur: number | null;
  years_experience: number;
  summary: string;
  work_preference: string | null;
  agency_assessment: string;
  consented: boolean;
  recent_employers: string[];
  recruiter_notes: string | null;
  cv_text: string | null;
  full_name: string | null;
  email: string | null;
  linkedin_url: string | null;
  problems: string[];
  row: number; // 1-based position in the source (a sheet's row number, or the record's position)
};

export type Field = Exclude<keyof KitRow, "problems" | "row">;

export const ALIASES: Record<Field, string[]> = {
  id: ["id", "ref", "candidateid", "agencyref", "reference", "recordid"],
  role_title: ["roletitle", "role", "title", "position", "jobtitle"],
  seniority: ["seniority", "level"],
  skills: ["skills", "keyskills"],
  location: ["location", "city", "region"],
  remote_ok: ["remoteok", "remote"],
  availability: ["availability", "available", "noticeperiod"],
  salary_min_eur: ["salaryminEUR", "salarymin", "minsalary", "salaryfrom"].map((s) => s.toLowerCase()),
  salary_max_eur: ["salarymaxEUR", "salarymax", "maxsalary", "salaryto"].map((s) => s.toLowerCase()),
  years_experience: ["yearsexperience", "years", "experience", "yearsofexperience"],
  summary: ["summary", "anonymisedsummary", "anonymizedsummary", "profile"],
  work_preference: ["workpreference", "worksetup", "workmode", "onsite", "relocation", "worklocation"],
  agency_assessment: ["agencyassessment", "assessment"],
  consented: ["consented", "consent"],
  recent_employers: ["recentemployers", "employers", "lastemployers"],
  recruiter_notes: ["recruiternotes", "notes"],
  cv_text: ["cvtext", "cv"],
  full_name: ["fullname", "name", "candidatename"],
  email: ["email", "contactemail", "emailaddress"],
  linkedin_url: ["linkedin", "linkedinurl"],
};

const SENIORITY = ["junior", "mid", "senior", "lead", "executive"];
export const PII = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|https?:\/\/|www\.|linkedin\.com|\+?\d[\d\s().-]{7,}\d/i;

const norm = (s: unknown): string => {
  if (s === null || s === undefined) return "";
  if (Array.isArray(s)) return s.map((x): string => norm(x)).filter(Boolean).join(", ");
  return String(s).trim();
};
export const headerKey = (s: string) => s.toLowerCase().replace(/[\s_\-()€.]/g, "");

function list(s: string): string[] {
  return s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
}

function num(s: string): number | null {
  const t = s.replace(/[€\s]/g, "").replace(/(\d)[.,](\d{3})(?!\d)/g, "$1$2");
  const k = /^(\d+(?:[.,]\d+)?)k$/i.exec(t);
  if (k) return Math.round(Number(k[1]!.replace(",", ".")) * 1000);
  const n = Number(t.replace(",", "."));
  return t && Number.isFinite(n) ? Math.round(n) : null;
}

function yes(s: string, fallback: boolean): boolean {
  if (!s) return fallback;
  return /^(y|yes|ja|true|1|x|ok|✓)$/i.test(s);
}

function availability(s: string): string {
  const t = s.toLowerCase();
  if (!t) return "1 month";
  if (/immediat|sofort|now|asap|^0/.test(t)) return "immediately";
  if (/3|three|drei|quarter/.test(t)) return "3 months";
  return "1 month";
}

function seniority(s: string): string {
  const t = s.toLowerCase();
  if (SENIORITY.includes(t)) return t;
  if (t.startsWith("sen")) return "senior";
  if (t.startsWith("jun")) return "junior";
  if (/head|exec|director|vp|chief|c-level/.test(t)) return "executive";
  if (t.includes("lead") || t.includes("principal") || t.includes("staff")) return "lead";
  return "mid";
}

// columns: optional mapping field → the agency's own column name, which wins over the built-in aliases.
export function parseRows(values: unknown[][], columns: Partial<Record<Field, string>> = {}): KitRow[] {
  if (!values.length) return [];
  const header = (values[0] ?? []).map((h) => headerKey(norm(h)));
  const col: Partial<Record<Field, number>> = {};
  for (const field of Object.keys(ALIASES) as Field[]) {
    const own = columns[field];
    const i = own ? header.indexOf(headerKey(own)) : header.findIndex((h) => ALIASES[field].includes(h));
    if (i >= 0) col[field] = i;
  }
  const cell = (row: unknown[], f: Field) => (col[f] === undefined ? "" : norm(row[col[f]!]));
  const out: KitRow[] = [];
  const seen = new Set<string>();
  for (const [i, row] of values.slice(1).entries()) {
    const id = cell(row, "id");
    const role = cell(row, "role_title");
    if (!id && !role) continue;
    const problems: string[] = [];
    if (!id) problems.push("missing id");
    if (!role) problems.push("missing role title");
    if (id && seen.has(id)) problems.push("duplicate id");
    const summary = cell(row, "summary");
    const assessment = cell(row, "agency_assessment");
    if (PII.test(summary) || PII.test(assessment) || PII.test(role) || PII.test(cell(row, "work_preference"))) problems.push("summary or assessment contains contact details");
    if (!cell(row, "email") && !cell(row, "linkedin_url")) problems.push("no email or LinkedIn (needed for the intro)");
    if (id) seen.add(id);
    out.push({
      id,
      role_title: role,
      seniority: seniority(cell(row, "seniority")),
      skills: list(cell(row, "skills")),
      location: cell(row, "location"),
      remote_ok: yes(cell(row, "remote_ok"), false),
      availability: availability(cell(row, "availability")),
      salary_min_eur: num(cell(row, "salary_min_eur")),
      salary_max_eur: num(cell(row, "salary_max_eur")),
      years_experience: num(cell(row, "years_experience")) ?? 0,
      summary,
      work_preference: cell(row, "work_preference") || null,
      agency_assessment: assessment,
      consented: yes(cell(row, "consented"), true),
      recent_employers: list(cell(row, "recent_employers")),
      recruiter_notes: cell(row, "recruiter_notes") || null,
      cv_text: cell(row, "cv_text") || null,
      full_name: cell(row, "full_name") || null,
      email: cell(row, "email").toLowerCase() || null,
      linkedin_url: cell(row, "linkedin_url") || null,
      problems,
      row: i + 2,
    });
  }
  return out;
}

// Records (objects keyed by column name, as Notion, Airtable or a JSON feed return them) → rows.
export function parseRecords(records: Record<string, unknown>[], columns: Partial<Record<Field, string>> = {}): KitRow[] {
  const keys: string[] = [];
  for (const r of records) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  const rows = parseRows([keys, ...records.map((r) => keys.map((k) => r[k]))], columns);
  return rows.map((r) => ({ ...r, row: r.row - 1 }));
}

// A row companies may find: complete, unique, consented and without contact details in public text.
export function usable(r: KitRow): boolean {
  return !!r.id && !!r.role_title && r.consented && !r.problems.some((p) => p !== "no email or LinkedIn (needed for the intro)");
}
