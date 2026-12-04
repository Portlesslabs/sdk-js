/**
 * An in-process fake of the Portless gateway implementing the whole `/api/v1` contract over real
 * HTTP. Used by the contract tests and by `pnpm examples:check`.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { CallToolResult, Server, Tool } from "../../src/index";
import {
  servers as baseServers,
  tools as baseTools,
  me,
  REVOKED_KEY,
  syncResult,
  TEST_KEY,
} from "./responses";

export interface LoggedRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string | undefined>;
  body: unknown;
}

export interface LoggedCall {
  tool: string;
  arguments: Record<string, unknown> | undefined;
  agentId: string | null;
}

export interface FakeGateway {
  /** Base URL, e.g. `http://127.0.0.1:54321`. */
  url: string;
  /** Every request received, in order. */
  requests: LoggedRequest[];
  /** Every tool call that reached an "upstream" (like the dashboard's Activity page). */
  calls: LoggedCall[];
  /** Make the next `count` requests to `path` fail with `status` (and `Retry-After: 0`). */
  failNext(path: string, status: number, count: number): void;
  /** Clear logs, counters and injected failures. */
  reset(): void;
  close(): Promise<void>;
}

/** Agents known to the workspace. */
export const AGENTS = [
  { id: "agt_ci", name: "ci-bot" },
  { id: "agt_cursor", name: "cursor" },
];

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Status for each contract error code (used by the `errors.<code>` tools). */
const ERROR_STATUS: Record<string, number> = {
  invalid_json: 400,
  invalid_request: 400,
  missing_api_key: 401,
  invalid_api_key: 401,
  tool_disabled: 403,
  tool_not_found: 404,
  server_not_found: 404,
  method_not_allowed: 405,
  invalid_endpoint: 422,
  endpoint_not_allowed: 422,
  credentials_unavailable: 500,
  internal_error: 500,
  transport_not_supported: 501,
  upstream_error: 502,
  upstream_unreachable: 502,
};

const flakyServer: Server = {
  id: "srv_flaky",
  name: "Flaky",
  namespace: "flaky",
  transport: "http",
  endpoint: "https://flaky.example/mcp",
  status: "degraded",
  credentialHeaders: [],
  createdAt: "2026-01-05T00:00:00.000Z",
};

const github = baseServers[0] as Server;
const summary = (s: Server): Tool["server"] => ({
  id: s.id,
  namespace: s.namespace,
  name: s.name,
  transport: s.transport,
  status: s.status,
});

const extraTools: Tool[] = [
  ["echo", "Echo arguments and agent back", github],
  ["fail", "Always fails (isError)", github],
  ["slow", "Sleeps before answering", github],
  ["rich", "Returns every content type", github],
  ["broken", "Upstream returns garbage", github],
  ["flaky", "503 twice, then succeeds", flakyServer],
].map(([name, description, server], i) => ({
  id: `tool_x${i}`,
  name: name as string,
  description: description as string,
  enabled: true,
  tool: `${(server as Server).namespace}.${name}`,
  server: summary(server as Server),
}));

const ALL_SERVERS: Server[] = [...baseServers, flakyServer];
const ALL_TOOLS: Tool[] = [...baseTools, ...extraTools];

function resolveAgent(nameOrId: string | undefined): string | null {
  if (!nameOrId) return null;
  return AGENTS.find((a) => a.id === nameOrId || a.name === nameOrId)?.id ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function startFakeGateway(): Promise<FakeGateway> {
  const requests: LoggedRequest[] = [];
  const calls: LoggedCall[] = [];
  const injected = new Map<string, { status: number; count: number }>();
  let flakyCount = 0;

  function parseTool(raw: unknown): { namespace: string; name: string } {
    if (typeof raw !== "string" || raw === "") {
      throw new HttpError(400, "invalid_request", '"tool" must be a non-empty string.');
    }
    const match = /^([^.]+?)(?:\.|__)(.+)$/.exec(raw);
    if (!match) throw new HttpError(400, "invalid_request", `Invalid tool name "${raw}".`);
    return { namespace: match[1] as string, name: match[2] as string };
  }

  /** The "upstream" behaviour of every tool. */
  async function runTool(
    qualified: { namespace: string; name: string },
    args: Record<string, unknown> | undefined,
    agentId: string | null,
  ): Promise<CallToolResult> {
    const { namespace, name } = qualified;
    if (namespace === "errors") {
      const status = ERROR_STATUS[name];
      if (status) throw new HttpError(status, name, `Simulated ${name}.`);
      throw new HttpError(404, "tool_not_found", `Tool "errors.${name}" not found.`);
    }
    const tool = ALL_TOOLS.find((t) => t.server.namespace === namespace && t.name === name);
    if (!tool) throw new HttpError(404, "tool_not_found", `Tool "${namespace}.${name}" not found.`);
    if (!tool.enabled) {
      throw new HttpError(
        403,
        "tool_disabled",
        `Tool "${tool.tool}" is disabled in the dashboard.`,
      );
    }
    if (tool.server.transport === "stdio") {
      throw new HttpError(
        501,
        "transport_not_supported",
        "stdio servers cannot be reached by the hosted gateway.",
      );
    }
    if (namespace === "down") {
      throw new HttpError(
        502,
        "upstream_unreachable",
        "Could not connect to the upstream MCP server.",
      );
    }
    calls.push({ tool: tool.tool, arguments: args, agentId });
    switch (name) {
      case "get_issue": {
        const issue = { number: Number(args?.issue_number ?? 1), title: "Bug", state: "open" };
        return {
          content: [{ type: "text", text: JSON.stringify(issue) }],
          structuredContent: issue,
        };
      }
      case "echo":
        return {
          content: [{ type: "text", text: JSON.stringify({ arguments: args ?? null, agentId }) }],
        };
      case "fail":
        return {
          content: [{ type: "text", text: "Something went wrong upstream" }],
          isError: true,
        };
      case "slow":
        await sleep(Number(args?.ms ?? 2_000));
        return { content: [{ type: "text", text: "finally" }] };
      case "rich":
        return {
          content: [
            { type: "text", text: "line 1" },
            { type: "image", data: "aGVsbG8=", mimeType: "image/png" },
            { type: "audio", data: "aGVsbG8=", mimeType: "audio/wav" },
            { type: "resource_link", uri: "file:///a.txt", name: "a.txt" },
            { type: "resource", resource: { uri: "file:///b.txt", text: "embedded" } },
            { type: "hologram", frames: 3 },
            { type: "text", text: "line 2" },
          ],
          _meta: { trace: "t1" },
        };
      case "broken":
        throw new HttpError(502, "upstream_error", "Upstream returned an invalid MCP response.");
      case "flaky":
        flakyCount++;
        if (flakyCount <= 2) {
          throw new HttpError(503, "upstream_unavailable", `Flaky failure #${flakyCount}.`);
        }
        return { content: [{ type: "text", text: `ok after ${flakyCount} attempts` }] };
      default:
        return { content: [{ type: "text", text: `${tool.tool} ran` }] };
    }
  }

  async function handleMcp(
    body: unknown,
    agentId: string | null,
  ): Promise<{ status: number; body?: unknown }> {
    const msg = body as {
      jsonrpc?: string;
      id?: unknown;
      method?: string;
      params?: Record<string, unknown>;
    };
    if (msg?.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return {
        status: 400,
        body: { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } },
      };
    }
    if (msg.id === undefined) return { status: 202 }; // notification
    const reply = (result: unknown) => ({
      status: 200,
      body: { jsonrpc: "2.0", id: msg.id, result },
    });
    switch (msg.method) {
      case "initialize":
        return reply({
          protocolVersion: "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "portless-fake", version: "0.0.0" },
        });
      case "tools/list":
        return reply({
          tools: ALL_TOOLS.filter((t) => t.enabled).map((t) => ({
            name: `${t.server.namespace}__${t.name}`,
            description: t.description,
            inputSchema: { type: "object" },
          })),
        });
      case "tools/call": {
        try {
          const parsed = parseTool(msg.params?.name);
          const args = msg.params?.arguments as Record<string, unknown> | undefined;
          return reply(await runTool(parsed, args, agentId));
        } catch (error) {
          const e = error as HttpError;
          return reply({ content: [{ type: "text", text: e.message }], isError: true });
        }
      }
      default:
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id: msg.id,
            error: { code: -32601, message: "Method not found" },
          },
        };
    }
  }

  async function route(
    req: IncomingMessage,
    url: URL,
    rawBody: string,
  ): Promise<{ status: number; body?: unknown; html?: string }> {
    const path = url.pathname;
    const method = req.method ?? "GET";

    const failure = injected.get(path);
    if (failure && failure.count > 0) {
      failure.count--;
      throw new HttpError(
        failure.status,
        failure.status === 502 ? "upstream_error" : "unavailable",
        "Injected failure.",
      );
    }

    // Auth.
    const auth = req.headers.authorization;
    if (!auth) throw new HttpError(401, "missing_api_key", "Missing Authorization header.");
    const key = /^Bearer (.+)$/.exec(auth)?.[1];
    if (key === REVOKED_KEY)
      throw new HttpError(401, "invalid_api_key", "This API key has been revoked.");
    if (key !== TEST_KEY) throw new HttpError(401, "invalid_api_key", "Unknown API key.");

    const headerAgent = req.headers["x-portless-agent"];
    const agentHeader = Array.isArray(headerAgent) ? headerAgent[0] : headerAgent;

    let body: unknown;
    if (rawBody !== "") {
      try {
        body = JSON.parse(rawBody);
      } catch {
        throw new HttpError(400, "invalid_json", "Request body is not valid JSON.");
      }
    }

    const allow = (...methods: string[]) => {
      if (!methods.includes(method)) {
        throw new HttpError(405, "method_not_allowed", `${method} is not allowed on ${path}.`);
      }
    };

    if (path === "/api/v1/me") {
      allow("GET");
      return { status: 200, body: { ...me, agentId: resolveAgent(agentHeader) } };
    }
    if (path === "/api/v1/servers") {
      allow("GET");
      return { status: 200, body: { servers: ALL_SERVERS } };
    }
    const sync = /^\/api\/v1\/servers\/([^/]+)\/sync$/.exec(path);
    if (sync) {
      allow("POST");
      const id = decodeURIComponent(sync[1] as string);
      const server = ALL_SERVERS.find((s) => s.id === id);
      if (!server) throw new HttpError(404, "server_not_found", `Server "${id}" not found.`);
      if (server.transport === "stdio") {
        throw new HttpError(
          501,
          "transport_not_supported",
          "stdio servers cannot be synced by the hosted gateway.",
        );
      }
      if (server.namespace === "down") {
        throw new HttpError(
          502,
          "upstream_unreachable",
          "Could not connect to the upstream MCP server.",
        );
      }
      return { status: 200, body: { ...syncResult, server: server.namespace } };
    }
    if (path === "/api/v1/tools") {
      allow("GET");
      const enabledOnly = url.searchParams.get("enabled") === "true";
      return {
        status: 200,
        body: { tools: enabledOnly ? ALL_TOOLS.filter((t) => t.enabled) : ALL_TOOLS },
      };
    }
    if (path === "/api/v1/tools/call") {
      allow("POST");
      const payload = body as Record<string, unknown> | undefined;
      if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
        throw new HttpError(400, "invalid_request", "Body must be a JSON object.");
      }
      const args = payload.arguments;
      if (
        args !== undefined &&
        (typeof args !== "object" || args === null || Array.isArray(args))
      ) {
        throw new HttpError(400, "invalid_request", '"arguments" must be a JSON object.');
      }
      if (payload.tool === "errors.html_502") {
        return {
          status: 502,
          html: "<html><body><h1>502 Bad Gateway</h1><p>nginx</p></body></html>",
        };
      }
      const qualified = parseTool(payload.tool);
      const agentId = resolveAgent(typeof payload.agent === "string" ? payload.agent : agentHeader);
      const started = Date.now();
      const result = await runTool(qualified, args as Record<string, unknown> | undefined, agentId);
      return {
        status: 200,
        body: {
          tool: `${qualified.namespace}.${qualified.name}`,
          latencyMs: Date.now() - started,
          result,
        },
      };
    }
    if (path === "/api/v1/mcp") {
      allow("POST");
      return handleMcp(body, resolveAgent(agentHeader));
    }
    throw new HttpError(404, "not_found", `No route for ${path}.`);
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const url = new URL(req.url ?? "/", "http://localhost");
    let parsedBody: unknown = rawBody;
    try {
      parsedBody = rawBody === "" ? undefined : JSON.parse(rawBody);
    } catch {}
    requests.push({
      method: req.method ?? "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers: Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : v]),
      ),
      body: parsedBody,
    });

    const send = (status: number, body?: unknown, html?: string) => {
      if (res.destroyed) return;
      const headers: Record<string, string> = {
        "cache-control": "no-store",
        "x-request-id": `req_${requests.length}`,
      };
      if (status === 503) headers["retry-after"] = "0";
      if (html !== undefined) {
        res.writeHead(status, { ...headers, "content-type": "text/html" }).end(html);
      } else if (body === undefined) {
        res.writeHead(status, headers).end();
      } else {
        res
          .writeHead(status, { ...headers, "content-type": "application/json" })
          .end(JSON.stringify(body));
      }
    };

    try {
      const out = await route(req, url, rawBody);
      send(out.status, out.body, out.html);
    } catch (error) {
      if (error instanceof HttpError) {
        send(error.status, { error: { code: error.code, message: error.message } });
      } else {
        send(500, { error: { code: "internal_error", message: "Unexpected fake gateway error." } });
      }
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    calls,
    failNext(path, status, count) {
      injected.set(path, { status, count });
    },
    reset() {
      requests.length = 0;
      calls.length = 0;
      injected.clear();
      flakyCount = 0;
    },
    close() {
      return new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}
