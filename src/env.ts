// Builds the Kit config from environment variables (Cloudflare secrets, Docker env, .env file).
import type { KitFileConfig, SourceConfig } from "./kit/index";
import type { Field } from "./kit/rows";

export type Env = Record<string, string | undefined>;

function need(env: Env, k: string): string {
  const v = String(env[k] ?? "").trim();
  if (!v) throw new Error(`Missing setting: ${k}`);
  return v;
}

export function configFromEnv(env: Env): KitFileConfig {
  if (env["KIT_CONFIG"]) return JSON.parse(env["KIT_CONFIG"]) as KitFileConfig;
  const type = need(env, "SOURCE_TYPE");
  const columns = env["COLUMNS"] ? (JSON.parse(env["COLUMNS"]) as Partial<Record<Field, string>>) : undefined;
  let source: SourceConfig;
  switch (type) {
    case "google_sheets":
      source = {
        type, sheet_id: need(env, "GOOGLE_SHEET_ID"), tab: env["GOOGLE_SHEET_TAB"] || "Candidates",
        service_account_email: need(env, "GOOGLE_SERVICE_ACCOUNT_EMAIL"), service_account_key: need(env, "GOOGLE_SERVICE_ACCOUNT_KEY"),
        ...(columns ? { columns } : {}),
      };
      break;
    case "notion":
      source = { type, database_id: need(env, "NOTION_DATABASE_ID"), token: need(env, "NOTION_TOKEN"), ...(columns ? { columns } : {}) };
      break;
    case "airtable":
      source = {
        type, base_id: need(env, "AIRTABLE_BASE_ID"), table: need(env, "AIRTABLE_TABLE"), token: need(env, "AIRTABLE_TOKEN"),
        ...(env["AIRTABLE_VIEW"] ? { view: env["AIRTABLE_VIEW"] } : {}), ...(columns ? { columns } : {}),
      };
      break;
    case "json_feed":
      source = { type, url: need(env, "FEED_URL"), ...(env["FEED_TOKEN"] ? { token: env["FEED_TOKEN"] } : {}), ...(columns ? { columns } : {}) };
      break;
    default:
      throw new Error(`SOURCE_TYPE must be google_sheets, notion, airtable or json_feed (Node/Docker also: postgres). Got: ${type}`);
  }
  return {
    name: need(env, "KIT_NAME"),
    key: need(env, "KIT_KEY"),
    source,
    ...(env["HIDE"] ? { hide: env["HIDE"].split(",").map((s) => s.trim()).filter(Boolean) as Field[] } : {}),
    ...(env["CACHE_SECONDS"] ? { cache_seconds: Number(env["CACHE_SECONDS"]) } : {}),
    ...(env["EVENT_WEBHOOK"] ? { event_webhook: env["EVENT_WEBHOOK"] } : {}),
  };
}
