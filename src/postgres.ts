// Node/Docker only: read candidates from a Postgres or MySQL-compatible database with one SQL query.
// The query returns one row per candidate with column names like the sheet template (id, role_title, skills, …).
// Use a read-only database user.
import { parseRecords } from "./kit/rows";
import type { Driver } from "./kit/drivers/types";

export async function postgresDriver(databaseUrl: string, query: string): Promise<Driver> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(databaseUrl, { max: 2, idle_timeout: 20 });
  return {
    kind: "postgres",
    async load() {
      const rows = await sql.unsafe(query);
      return parseRecords(rows as unknown as Record<string, unknown>[]);
    },
  };
}
