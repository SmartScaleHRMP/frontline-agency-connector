// Airtable table, read live with a personal access token scoped by the agency to this one base (read only).
import { parseRecords } from "../rows";
import { readJson, type Columns, type Driver, type FetchLike } from "./types";

export type AirtableConfig = {
  type: "airtable";
  base_id: string;
  table: string; // table name or id
  token: string; // personal access token with data.records:read on this base
  view?: string;
  columns?: Columns;
};

export function airtable(cfg: AirtableConfig, f: FetchLike = fetch): Driver {
  return {
    kind: "airtable",
    async load() {
      const records: Record<string, unknown>[] = [];
      let offset: string | undefined;
      for (let page = 0; page < 20; page++) {
        const q = new URLSearchParams({ pageSize: "100", ...(cfg.view ? { view: cfg.view } : {}), ...(offset ? { offset } : {}) });
        const res = await f(`https://api.airtable.com/v0/${encodeURIComponent(cfg.base_id)}/${encodeURIComponent(cfg.table)}?${q}`, {
          headers: { authorization: `Bearer ${cfg.token}` },
        });
        const body = await readJson(res, "Airtable");
        for (const r of body.records ?? []) records.push({ ...(r.fields ?? {}) });
        if (!body.offset) break;
        offset = body.offset;
      }
      return parseRecords(records, cfg.columns);
    },
  };
}
