// Cloudflare Workers entry. Settings come from the Worker's variables and secrets (see README).
import { kitFromConfig, type Kit } from "./kit/index";
import { configFromEnv, type Env } from "./env";

let kit: Kit | null = null;
let error: string | null = null;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!kit && !error) {
      try {
        kit = kitFromConfig(configFromEnv(env));
      } catch (e) {
        error = (e as Error).message;
      }
    }
    if (!kit) return new Response(JSON.stringify({ error: `Connector not configured: ${error}` }), { status: 500, headers: { "content-type": "application/json" } });
    return kit.handle(request);
  },
};
