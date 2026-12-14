// Connector Kit entry: build a Kit from a plain config object (JSON file, env vars or Frontline's managed settings).
import { airtable, type AirtableConfig } from "./drivers/airtable";
import { googleSheets, type GoogleSheetsConfig } from "./drivers/google-sheets";
import { jsonFeed, type JsonFeedConfig } from "./drivers/json-feed";
import { notion, type NotionConfig } from "./drivers/notion";
import type { Driver, FetchLike } from "./drivers/types";
import type { Field } from "./rows";
import { createKit, type KitConfig } from "./server";

export type SourceConfig = GoogleSheetsConfig | NotionConfig | AirtableConfig | JsonFeedConfig;

export type KitFileConfig = {
  name: string;
  key: string;
  source: SourceConfig;
  hide?: Field[];
  cache_seconds?: number;
  event_webhook?: string; // optional: intro/hire notices are POSTed here as JSON
};

export function driverFor(source: SourceConfig, f: FetchLike = fetch): Driver {
  switch (source.type) {
    case "google_sheets":
      return googleSheets(source, f);
    case "notion":
      return notion(source, f);
    case "airtable":
      return airtable(source, f);
    case "json_feed":
      return jsonFeed(source, f);
    default:
      throw new Error(`Unknown source type: ${(source as { type?: string }).type}`);
  }
}

export function kitFromConfig(c: KitFileConfig, f: FetchLike = fetch, extra: Partial<KitConfig> = {}) {
  if (!c.key || c.key.length < 24) throw new Error("Kit config: key must be at least 24 characters.");
  return createKit({
    name: c.name,
    key: c.key,
    driver: driverFor(c.source, f),
    ...(c.hide ? { hide: c.hide } : {}),
    ...(c.cache_seconds !== undefined ? { cacheMs: c.cache_seconds * 1000 } : {}),
    ...(c.event_webhook
      ? {
          onEvent: async (e) => {
            await f(c.event_webhook!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(e) }).catch(() => {});
          },
        }
      : {}),
    ...extra,
  });
}

export { createKit } from "./server";
export type { Kit, KitConfig } from "./server";
export * from "./standard";
export { parseRows, parseRecords, usable, type KitRow, type Field } from "./rows";
