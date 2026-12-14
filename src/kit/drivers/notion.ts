// Notion database, read live with a Notion integration token. The agency shares the database with the
// integration ("Connections" in the database menu). Property names map to columns like a sheet's headers.
import { parseRecords } from "../rows";
import { readJson, type Columns, type Driver, type FetchLike } from "./types";

export type NotionConfig = {
  type: "notion";
  database_id: string; // the id, or the database URL
  token: string; // Notion integration secret
  columns?: Columns;
  notion_version?: string; // default "2022-06-28"
};

export function notionIdFrom(v: string): string {
  const m = /([0-9a-f]{32})/i.exec(v.replace(/-/g, ""));
  return m ? m[1]!.toLowerCase() : v.trim();
}

// Plain text of one Notion property value.
export function notionValue(p: any): unknown {
  if (!p || typeof p !== "object") return "";
  switch (p.type) {
    case "title":
    case "rich_text":
      return (p[p.type] ?? []).map((t: any) => t?.plain_text ?? "").join("");
    case "number":
      return p.number;
    case "select":
    case "status":
      return p[p.type]?.name ?? "";
    case "multi_select":
      return (p.multi_select ?? []).map((o: any) => o?.name).filter(Boolean);
    case "checkbox":
      return p.checkbox ? "yes" : "no";
    case "email":
    case "url":
    case "phone_number":
      return p[p.type] ?? "";
    case "date":
      return p.date?.start ?? "";
    case "people":
      return (p.people ?? []).map((u: any) => u?.name).filter(Boolean);
    case "formula":
      return p.formula ? p.formula[p.formula.type] : "";
    case "unique_id":
      return p.unique_id ? `${p.unique_id.prefix ? `${p.unique_id.prefix}-` : ""}${p.unique_id.number}` : "";
    default:
      return "";
  }
}

export function notion(cfg: NotionConfig, f: FetchLike = fetch): Driver {
  return {
    kind: "notion",
    async load() {
      const id = notionIdFrom(cfg.database_id);
      const records: Record<string, unknown>[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 20; page++) {
        const res = await f(`https://api.notion.com/v1/databases/${id}/query`, {
          method: "POST",
          headers: { authorization: `Bearer ${cfg.token}`, "Notion-Version": cfg.notion_version ?? "2022-06-28", "content-type": "application/json" },
          body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
        });
        const body = await readJson(res, "Notion");
        for (const r of body.results ?? []) {
          const rec: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(r.properties ?? {})) rec[k] = notionValue(v);
          records.push(rec);
        }
        if (!body.has_more) break;
        cursor = body.next_cursor;
      }
      return parseRecords(records, cfg.columns);
    },
  };
}
