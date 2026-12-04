import type {
  CallToolResult,
  Me,
  Server,
  SyncResult,
  Tool,
  ToolCallResponse,
} from "../../src/index";

/** A syntactically valid test key. Tests assert this string never leaks. */
export const TEST_KEY = "pl_live_test_9f8e7d6c5b4a3210SECRET";
/** A second key the fake gateway treats as revoked. */
export const REVOKED_KEY = "pl_live_revoked_0000000000SECRET";

export const me: Me = {
  workspace: "acme",
  key: { id: "key_123", name: "CI key" },
  agentId: null,
};

export const servers: Server[] = [
  {
    id: "srv_github",
    name: "GitHub",
    namespace: "github",
    transport: "http",
    endpoint: "https://mcp.github.example/mcp",
    status: "healthy",
    credentialHeaders: ["Authorization"],
    createdAt: "2026-01-02T03:04:05.000Z",
  },
  {
    id: "srv_local",
    name: "Local files",
    namespace: "local",
    transport: "stdio",
    endpoint: "npx some-mcp-server",
    status: "offline",
    credentialHeaders: [],
    createdAt: "2026-01-03T03:04:05.000Z",
  },
  {
    id: "srv_down",
    name: "Down",
    namespace: "down",
    transport: "sse",
    endpoint: "https://down.example/sse",
    status: "offline",
    credentialHeaders: ["X-Api-Key"],
    createdAt: "2026-01-04T03:04:05.000Z",
  },
];

function serverSummary(server: Server): Tool["server"] {
  return {
    id: server.id,
    namespace: server.namespace,
    name: server.name,
    transport: server.transport,
    status: server.status,
  };
}

const [github, local, down] = servers as [Server, Server, Server];

export const tools: Tool[] = [
  {
    id: "tool_1",
    name: "get_issue",
    description: "Get an issue",
    enabled: true,
    tool: "github.get_issue",
    server: serverSummary(github),
  },
  {
    id: "tool_2",
    name: "create_issue",
    description: "Create an issue",
    enabled: false,
    tool: "github.create_issue",
    server: serverSummary(github),
  },
  {
    id: "tool_3",
    name: "read_file",
    description: "Read a local file",
    enabled: true,
    tool: "local.read_file",
    server: serverSummary(local),
  },
  {
    id: "tool_4",
    name: "ping",
    description: "Ping",
    enabled: true,
    tool: "down.ping",
    server: serverSummary(down),
  },
];

export const syncResult: SyncResult = {
  server: "github",
  added: ["github.list_prs"],
  updated: ["github.get_issue"],
  missing: [],
};

export const issueResult: CallToolResult = {
  content: [
    { type: "text", text: '{"number":1,"title":"Bug"}' },
    { type: "image", data: "aGVsbG8=", mimeType: "image/png" },
    { type: "text", text: "second part" },
  ],
  structuredContent: { number: 1, title: "Bug" },
};

export const toolCall: ToolCallResponse = {
  tool: "github.get_issue",
  latencyMs: 42,
  result: issueResult,
};

export const failedCall: ToolCallResponse = {
  tool: "github.get_issue",
  latencyMs: 7,
  result: { content: [{ type: "text", text: "Issue not found" }], isError: true },
};

export function errorBody(
  code: string,
  message: string,
): { error: { code: string; message: string } } {
  return { error: { code, message } };
}

/** Every gateway error from the API contract: [status, code]. */
export const CONTRACT_ERRORS: ReadonlyArray<readonly [number, string]> = [
  [400, "invalid_json"],
  [400, "invalid_request"],
  [401, "missing_api_key"],
  [401, "invalid_api_key"],
  [403, "tool_disabled"],
  [404, "tool_not_found"],
  [404, "server_not_found"],
  [405, "method_not_allowed"],
  [422, "invalid_endpoint"],
  [422, "endpoint_not_allowed"],
  [500, "credentials_unavailable"],
  [500, "internal_error"],
  [501, "transport_not_supported"],
  [502, "upstream_error"],
  [502, "upstream_unreachable"],
];
