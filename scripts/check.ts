// Runs Frontline's conformance check against your connector: npx tsx scripts/check.ts <url> <key>
import { runConformance } from "../src/kit/standard";

const [url, key] = process.argv.slice(2);
if (!url || !key) {
  console.error("Usage: npx tsx scripts/check.ts <connector url> <key>");
  process.exit(2);
}
const call = (withKey: boolean) => async (name: string, args: Record<string, unknown>) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(withKey ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (body?.result?.isError) throw new Error(body.result.content?.[0]?.text ?? "error");
  return body?.result?.structuredContent ?? null;
};
const r = await runConformance(call(true), call(false));
for (const c of r.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}${c.ms !== undefined ? ` (${c.ms} ms)` : ""}`);
console.log(`\n${r.ok ? "PASS" : "FAIL"}: ${r.candidates} searchable candidates${r.problems.length ? `, ${r.problems.length} rows with problems` : ""}`);
for (const p of r.problems) console.log(`  row ${p.row ?? "?"} ${p.id || "(no id)"}: ${p.problems.join("; ")}`);
process.exit(r.ok ? 0 : 1);
