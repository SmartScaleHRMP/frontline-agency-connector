// Node 18+ / Docker entry: `node dist/node.js`. Settings from environment variables or config.json.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { createKit, kitFromConfig, type Kit } from "./kit/index";
import { configFromEnv } from "./env";
import { postgresDriver } from "./postgres";

async function build(): Promise<Kit> {
  const env = { ...process.env };
  if (!env["KIT_CONFIG"] && existsSync("config.json")) env["KIT_CONFIG"] = readFileSync("config.json", "utf8");
  if (env["SOURCE_TYPE"] === "postgres") {
    if (!env["KIT_KEY"] || env["KIT_KEY"].length < 24) throw new Error("KIT_KEY must be at least 24 characters.");
    return createKit({
      name: env["KIT_NAME"] ?? "Agency",
      key: env["KIT_KEY"],
      driver: await postgresDriver(String(env["DATABASE_URL"]), String(env["SQL_QUERY"] ?? "select * from frontline_candidates")),
    });
  }
  return kitFromConfig(configFromEnv(env));
}

const kit = await build();
const port = Number(process.env["PORT"] ?? 8787);
createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const request = new Request(`http://localhost${req.url ?? "/"}`, {
    method: req.method ?? "GET",
    headers: Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)] as [string, string]])),
    ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {}),
  });
  const response = await kit.handle(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, () => console.log(`Frontline connector listening on :${port}`));
