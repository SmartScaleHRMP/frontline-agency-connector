// Any system that can publish its candidates as JSON at a protected URL (custom ATS, in-house database, an
// automation tool). The feed returns an array of objects, or { candidates: [...] }, with the same column
// names as the Google Sheet template. Only the Kit reads the feed; Frontline never sees its URL or key.
import { parseRecords } from "../rows";
import { readJson, type Columns, type Driver, type FetchLike } from "./types";

export type JsonFeedConfig = {
  type: "json_feed";
  url: string;
  token?: string; // sent as "Authorization: Bearer <token>"
  columns?: Columns;
};

export function jsonFeed(cfg: JsonFeedConfig, f: FetchLike = fetch): Driver {
  return {
    kind: "json_feed",
    async load() {
      const res = await f(cfg.url, { headers: { accept: "application/json", ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}) } });
      const body = await readJson(res, "JSON feed");
      const list = Array.isArray(body) ? body : Array.isArray(body?.candidates) ? body.candidates : [];
      return parseRecords(list, cfg.columns);
    },
  };
}
