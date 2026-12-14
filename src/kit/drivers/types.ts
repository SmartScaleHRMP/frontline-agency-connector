import type { Field, KitRow } from "../rows";

// A driver reads the agency's candidates from one tool, live. It returns every row it found, problem rows
// included (the Kit decides what is usable). Credentials live in the driver's own config, owned by the agency.
export type Driver = { kind: string; load: () => Promise<KitRow[]> };
export type Columns = Partial<Record<Field, string>>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function readJson(res: Response, what: string): Promise<any> {
  if (res.status === 401 || res.status === 403) throw new Error(`${what}: access denied (HTTP ${res.status}). Check the key and sharing.`);
  if (res.status === 404) throw new Error(`${what}: not found (HTTP 404). Check the id and sharing.`);
  if (!res.ok) throw new Error(`${what}: HTTP ${res.status}`);
  return res.json();
}
