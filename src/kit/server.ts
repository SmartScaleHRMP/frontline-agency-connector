// The Connector Kit's MCP server: implements the Frontline Agency Standard v1 on top of any driver.
// Runs anywhere `Request`/`Response` exist (Cloudflare Workers, Node 18+, Deno, Bun, or inside Frontline).
// The agency owns the config: its data credentials (in the driver), its key for Frontline, and which fields leave.
import { type Field, type KitRow, usable } from "./rows";
import type { Driver } from "./drivers/types";
import { LEVEL_FIELDS, STANDARD_VERSION, toProfile, type AgencyEvent, type Level, type SearchQuery } from "./standard";

export type KitConfig = {
  name: string;
  key: string; // the key the agency gives Frontline; every call must carry it
  driver: Driver;
  hide?: Field[]; // fields the agency never sends (e.g. ["cv_text", "salary_max_eur"])
  cacheMs?: number; // how long one read of the source is reused (default 20 s)
  onEvent?: (e: AgencyEvent) => Promise<void> | void; // intro / hire notices from Frontline
};

const TOOLS = [
  { name: "describe", description: "Standard version, agency name, candidate count and data problems.", inputSchema: { type: "object", properties: {} } },
  {
    name: "search_candidates",
    description: "Anonymised candidate profiles, loosely matched to the query.",
    inputSchema: {
      type: "object",
      properties: {
        role: { type: "string" }, skills: { type: "array", items: { type: "string" } }, seniority: { type: "string" },
        location: { type: "string" }, max_salary_eur: { type: "number" }, availability: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 200 },
      },
    },
  },
  {
    name: "get_candidate",
    description: "One candidate at one level: profile, checks, notes or identity.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, level: { type: "string", enum: ["profile", "checks", "notes", "identity"] } },
      required: ["id", "level"],
    },
  },
  {
    name: "notify_event",
    description: "Frontline tells the agency about an intro or a hire (never which company).",
    inputSchema: {
      type: "object",
      properties: {
        event: { type: "string", enum: ["intro", "hire"] }, intro_ref: { type: "string" }, candidate_id: { type: "string" },
        role_title: { type: "string" }, fee_protection_until: { type: "string" }, hired_on: { type: "string" },
      },
      required: ["event", "intro_ref", "candidate_id"],
    },
  },
];

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 1);

// "marketer" → "market" so it also finds "Marketing"; "developer" → "develop" finds "Development".
const stem = (w: string) => {
  for (const suf of ["ers", "ing", "ment", "er", "s"]) if (w.endsWith(suf) && w.length - suf.length >= 4) return w.slice(0, -suf.length);
  return w;
};

// Loose match: any role word or skill (stemmed) appears in the candidate's role, skills or summary.
// Deliberately generous; Frontline decides relevance and ranks.
export function matches(r: KitRow, q: SearchQuery): boolean {
  const want = [...words(q.role ?? ""), ...(q.skills ?? []).flatMap((s) => words(String(s)))].map(stem);
  if (!want.length) return true;
  const hay = `${r.role_title} ${r.skills.join(" ")} ${r.summary}`.toLowerCase();
  return want.some((w) => hay.includes(w)); // "engineer" also finds "Engineering Manager"
}

export function createKit(cfg: KitConfig) {
  const hidden = new Set<string>(cfg.hide ?? []);
  let cache: { at: number; rows: KitRow[] } | null = null;

  async function rows(): Promise<KitRow[]> {
    if (cache && Date.now() - cache.at < (cfg.cacheMs ?? 20_000)) return cache.rows;
    const all = await cfg.driver.load();
    cache = { at: Date.now(), rows: all };
    return all;
  }

  const strip = <T extends Record<string, unknown>>(o: T): T => {
    for (const k of Object.keys(o)) if (hidden.has(k)) delete o[k];
    return o;
  };

  async function profileOf(r: KitRow) {
    const p = toProfile(r as unknown as Record<string, unknown>);
    if (r.email) p.person_key = await sha256Hex(r.email.trim().toLowerCase());
    return strip(p as unknown as Record<string, unknown>);
  }

  async function call(tool: string, args: Record<string, any>): Promise<any> {
    switch (tool) {
      case "describe": {
        const all = await rows();
        return {
          standard: STANDARD_VERSION,
          name: cfg.name,
          source: cfg.driver.kind,
          candidates: all.filter(usable).length,
          updated_at: new Date(cache?.at ?? Date.now()).toISOString(),
          problems: all.filter((r) => r.problems.length || !r.consented).map((r) => ({
            id: r.id,
            row: r.row,
            role_title: r.role_title,
            problems: [...(r.consented ? [] : ["marked as not consented"]), ...r.problems],
          })),
        };
      }
      case "search_candidates": {
        const limit = Math.min(Math.max(Number(args["limit"]) || 50, 1), 200);
        const found = (await rows()).filter((r) => usable(r) && matches(r, args as SearchQuery)).slice(0, limit);
        return { candidates: await Promise.all(found.map(profileOf)) };
      }
      case "get_candidate": {
        const level = String(args["level"] ?? "profile") as Level;
        if (!LEVEL_FIELDS[level]) throw new Error(`Unknown level: ${level}`);
        const r = (await rows()).find((x) => x.id === String(args["id"] ?? ""));
        if (!r || !usable(r)) return null;
        const out: Record<string, unknown> = { ...(await profileOf(r)) };
        for (const f of LEVEL_FIELDS[level]) out[f] = (r as unknown as Record<string, unknown>)[f] ?? null;
        return strip(out);
      }
      case "notify_event": {
        const e = args as AgencyEvent;
        if (e.event !== "intro" && e.event !== "hire") throw new Error("Unknown event");
        await cfg.onEvent?.(e);
        return { ok: true };
      }
      default:
        throw new Error(`Unknown tool: ${tool}`);
    }
  }

  async function rpc(msg: any) {
    const { id, method, params } = msg ?? {};
    const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
    const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
    if (msg?.jsonrpc !== "2.0" || typeof method !== "string") return fail(-32600, "Invalid Request");
    switch (method) {
      case "initialize":
        return ok({
          protocolVersion: params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "frontline-agency-connector", version: `standard-${STANDARD_VERSION}` },
        });
      case "ping":
        return ok({});
      case "tools/list":
        return ok({ tools: TOOLS });
      case "tools/call":
        try {
          const result = await call(String(params?.name ?? ""), params?.arguments ?? {});
          return ok({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result ?? undefined, isError: false });
        } catch (e) {
          return ok({ content: [{ type: "text", text: (e as Error).message }], isError: true });
        }
      default:
        return id === undefined || id === null ? null : fail(-32601, `Method not found: ${method}`);
    }
  }

  async function handle(req: Request): Promise<Response> {
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (req.method === "GET") return json({ name: "frontline-agency-connector", standard: STANDARD_VERSION, transport: "streamable-http" });
    if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
    const auth = req.headers.get("authorization") ?? "";
    const given = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    if (!safeEqual(given, cfg.key)) return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } }, 401);
    let body: any;
    try {
      body = await req.json();
    } catch {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
    }
    const out = Array.isArray(body) ? (await Promise.all(body.map(rpc))).filter(Boolean) : await rpc(body);
    return out ? json(out) : new Response(null, { status: 202 });
  }

  return { handle, call, clearCache: () => (cache = null) };
}

export type Kit = ReturnType<typeof createKit>;
