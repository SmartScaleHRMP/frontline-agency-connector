// Google Sheet, read live with a Google service account (read-only scope). The sheet is shared, view only,
// with the service account's email. Self-hosted: the agency's own service account. Managed: Frontline's.
import { parseRows } from "../rows";
import { readJson, type Columns, type Driver, type FetchLike } from "./types";

export type GoogleSheetsConfig = {
  type: "google_sheets";
  sheet_id: string; // the id, or the whole sheet URL
  tab?: string; // default "Candidates"
  service_account_email: string;
  service_account_key: string; // PEM private key; "\n" escapes are accepted
  columns?: Columns;
};

function b64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function sheetIdFrom(v: string): string {
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(v);
  return ((m ? m[1] : v) ?? "").trim();
}

const tokens = new Map<string, { value: string; exp: number }>();

async function accessToken(cfg: GoogleSheetsConfig, f: FetchLike): Promise<string> {
  const email = cfg.service_account_email.trim();
  const hit = tokens.get(email);
  if (hit && hit.exp - 60 > Date.now() / 1000) return hit.value;
  const pem = cfg.service_account_key.replace(/\\n/g, "\n");
  if (!email || !pem.trim()) throw new Error("Google Sheets: service account email or key missing.");
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: email, scope: "https://www.googleapis.com/auth/spreadsheets.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claims}`));
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claims}.${b64url(sig)}` }).toString(),
  });
  const body = await readJson(res, "Google sign-in");
  tokens.set(email, { value: String(body.access_token), exp: now + Number(body.expires_in ?? 3600) });
  return String(body.access_token);
}

export function googleSheets(cfg: GoogleSheetsConfig, f: FetchLike = fetch): Driver {
  return {
    kind: "google_sheets",
    async load() {
      const id = sheetIdFrom(cfg.sheet_id);
      if (!id) throw new Error("Google Sheets: no sheet id.");
      const tab = cfg.tab?.trim() || "Candidates";
      const range = encodeURIComponent(`${tab}!A1:Z2000`);
      const res = await f(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values/${range}?majorDimension=ROWS`, {
        headers: { authorization: `Bearer ${await accessToken(cfg, f)}` },
      });
      if (res.status === 403 || res.status === 404)
        throw new Error(`Google Sheets: can't open the sheet. Share it (view only) with ${cfg.service_account_email} and check the tab name "${tab}".`);
      const body = await readJson(res, "Google Sheets");
      return parseRows(Array.isArray(body.values) ? body.values : [], cfg.columns);
    },
  };
}

export function clearGoogleTokens() {
  tokens.clear();
}
