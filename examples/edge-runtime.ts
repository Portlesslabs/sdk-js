/**
 * Using the SDK inside a fetch handler (Cloudflare Workers, Vercel Edge, Deno Deploy, Bun.serve).
 *
 * The API key stays on the server (a Worker secret / environment variable); the browser only
 * talks to this handler. Deploy as a Cloudflare Worker with:
 *   wrangler secret put PORTLESS_API_KEY
 *
 *   GET /issue?number=1  ->  { tool, latencyMs, issue }
 */
import { Portless, PortlessError } from "@portlesslabs/sdk";

export interface Env {
  PORTLESS_API_KEY: string;
  PORTLESS_BASE_URL?: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/issue") return json({ error: "not found" }, 404);

    const portless = new Portless({
      apiKey: env.PORTLESS_API_KEY,
      ...(env.PORTLESS_BASE_URL ? { baseUrl: env.PORTLESS_BASE_URL } : {}),
      agent: "edge-worker",
      timeoutMs: 25_000,
    });

    try {
      const call = await portless.tools.run(
        "github.get_issue",
        { owner: "acme", repo: "app", issue_number: Number(url.searchParams.get("number") ?? 1) },
        // Stop the upstream call if the client disconnects.
        { signal: request.signal },
      );
      return json({ tool: call.tool, latencyMs: call.latencyMs, issue: call.json() });
    } catch (error) {
      if (error instanceof PortlessError) {
        // Safe to return: SDK errors never contain the API key.
        return json({ error: error.code, message: error.message }, error.status ?? 502);
      }
      throw error;
    }
  },
};
