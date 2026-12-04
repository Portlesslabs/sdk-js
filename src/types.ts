/**
 * Hand-written types for the Portless gateway HTTP API (`/api/v1`).
 * They mirror the API contract exactly; see the README's API reference.
 *
 * @packageDocumentation
 */

/**
 * How the gateway reaches an upstream MCP server.
 * `stdio` servers cannot be reached by the hosted gateway.
 */
export type Transport = "http" | "sse" | "stdio";

/** Health of an upstream MCP server as last observed by the gateway. */
export type ServerStatus = "healthy" | "degraded" | "offline";

/** Response of `GET /api/v1/me`: who the API key belongs to. */
export interface Me {
  /** Workspace the API key belongs to. */
  workspace: string;
  /** The API key used for the request (never includes the secret). */
  key: {
    /** API key id. */
    id: string;
    /** Human-readable key name set in the dashboard. */
    name: string;
  };
  /** The agent the request was attributed to, or `null` if none (or an unknown name) was sent. */
  agentId: string | null;
}

/** An upstream MCP server registered in the Portless dashboard. */
export interface Server {
  /** Server id; pass it to `servers.sync()`. */
  id: string;
  /** Display name. */
  name: string;
  /** Unique namespace; tool names are qualified as `namespace.tool`. */
  namespace: string;
  /** How the gateway connects to the server. */
  transport: Transport;
  /** Upstream endpoint URL (or command for stdio servers). */
  endpoint: string;
  /** Last observed health. */
  status: ServerStatus;
  /** Names of the credential headers the gateway injects. Values are never returned. */
  credentialHeaders: string[];
  /** Creation time, ISO 8601. */
  createdAt: string;
}

/**
 * Response of `POST /api/v1/servers/{id}/sync`.
 * Entries are qualified tool names, e.g. `github.get_issue`.
 */
export interface SyncResult {
  /** Namespace of the synced server. */
  server: string;
  /** Tools discovered for the first time. */
  added: string[];
  /** Tools whose definition changed. */
  updated: string[];
  /** Tools known to Portless that the upstream no longer lists. */
  missing: string[];
}

/** The server a {@link Tool} belongs to (summary). */
export interface ToolServer {
  /** Server id. */
  id: string;
  /** Server namespace. */
  namespace: string;
  /** Server display name. */
  name: string;
  /** Server transport. */
  transport: Transport;
  /** Server health. */
  status: ServerStatus;
}

/** A tool exposed through the gateway. */
export interface Tool {
  /** Tool id. */
  id: string;
  /** Unqualified tool name as the upstream reports it, e.g. `get_issue`. */
  name: string;
  /** Tool description from the upstream. */
  description: string;
  /** Whether the tool is switched on in the dashboard. Disabled tools return 403. */
  enabled: boolean;
  /** Qualified name to pass to `tools.call()`, e.g. `github.get_issue`. */
  tool: string;
  /** The server that provides this tool. */
  server: ToolServer;
}

/** Text content returned by a tool. */
export interface TextContent {
  /** Discriminator. */
  type: "text";
  /** The text. */
  text: string;
  /** Optional MCP annotations and metadata. */
  [key: string]: unknown;
}

/** Base64 image content returned by a tool. */
export interface ImageContent {
  /** Discriminator. */
  type: "image";
  /** Base64-encoded image bytes. */
  data: string;
  /** MIME type, e.g. `image/png`. */
  mimeType: string;
  /** Optional MCP annotations and metadata. */
  [key: string]: unknown;
}

/** Base64 audio content returned by a tool. */
export interface AudioContent {
  /** Discriminator. */
  type: "audio";
  /** Base64-encoded audio bytes. */
  data: string;
  /** MIME type, e.g. `audio/wav`. */
  mimeType: string;
  /** Optional MCP annotations and metadata. */
  [key: string]: unknown;
}

/** A link to a resource the client may fetch separately. */
export interface ResourceLinkContent {
  /** Discriminator. */
  type: "resource_link";
  /** Resource URI. */
  uri: string;
  /** Optional resource name. */
  name?: string;
  /** Other MCP fields (title, description, mimeType, annotations, ...). */
  [key: string]: unknown;
}

/** Contents of an embedded resource. */
export interface ResourceContents {
  /** Resource URI. */
  uri: string;
  /** MIME type, if known. */
  mimeType?: string;
  /** Text contents (text resources). */
  text?: string;
  /** Base64 contents (binary resources). */
  blob?: string;
  /** Other MCP fields. */
  [key: string]: unknown;
}

/** A resource embedded directly in the tool result. */
export interface EmbeddedResourceContent {
  /** Discriminator. */
  type: "resource";
  /** The embedded resource. */
  resource: ResourceContents;
  /** Optional MCP annotations and metadata. */
  [key: string]: unknown;
}

/** Any content type this SDK version doesn't know about yet (forward compatibility). */
export interface UnknownContent {
  /** Content type. */
  type: string;
  /** Content fields. */
  [key: string]: unknown;
}

/** One content block of a {@link CallToolResult}. */
export type ContentBlock =
  | TextContent
  | ImageContent
  | AudioContent
  | ResourceLinkContent
  | EmbeddedResourceContent
  | UnknownContent;

/** The MCP `CallToolResult` exactly as the upstream server returned it. */
export interface CallToolResult {
  /** Content blocks. */
  content: ContentBlock[];
  /** Structured (JSON) output, if the tool declares an output schema. */
  structuredContent?: Record<string, unknown>;
  /** `true` when the tool ran but failed. The HTTP status is still 200. */
  isError?: boolean;
  /** MCP metadata. */
  _meta?: Record<string, unknown>;
}

/** Raw response body of `POST /api/v1/tools/call`. */
export interface ToolCallResponse {
  /** Qualified tool name that was called. */
  tool: string;
  /** Gateway-measured latency of the upstream call, in milliseconds. */
  latencyMs: number;
  /** The upstream result. */
  result: CallToolResult;
}

/**
 * A `fetch`-compatible function. The global `fetch` of every supported runtime satisfies it.
 * The SDK always calls it with an absolute URL string.
 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Options for `new Portless(options)`. */
export interface PortlessOptions {
  /**
   * API key (`pl_live_...`). Defaults to the `PORTLESS_API_KEY` environment variable.
   * Never ship a real key to browser code: anyone who can open devtools can read it.
   */
  apiKey?: string;
  /**
   * Gateway base URL. Defaults to `PORTLESS_BASE_URL`, then `https://www.initpbj.dev`.
   * Trailing slashes are removed.
   */
  baseUrl?: string;
  /**
   * Default agent name or id, sent as `X-Portless-Agent` on every request.
   * The gateway ignores names it doesn't know.
   */
  agent?: string;
  /** Per-request timeout in milliseconds (each attempt). Default `60000`. */
  timeoutMs?: number;
  /** Retries for idempotent requests (GETs) on network errors and 502/503/504. Default `2`. */
  maxRetries?: number;
  /** Custom `fetch` (testing, proxies). Defaults to the global `fetch`. */
  fetch?: FetchLike;
  /** Extra headers sent on every request. They cannot override `Authorization`. */
  headers?: Record<string, string>;
}

/** Per-call options for `tools.call()` and `tools.run()`. */
export interface CallOptions {
  /** Agent name or id for this call; overrides the client's default `agent`. */
  agent?: string;
  /** Abort the call. Rejects with the signal's reason (an `AbortError` by default). */
  signal?: AbortSignal;
  /** Timeout for this call in milliseconds; overrides the client's `timeoutMs`. */
  timeoutMs?: number;
  /**
   * Retry on network errors and 502/503/504. Default `false`, because tool calls may
   * have side effects (a retried "create issue" can create two issues).
   * Only enable it for idempotent tools.
   */
  retry?: boolean;
}

/** Options for `tools.list()`. */
export interface ListToolsOptions {
  /** `true`: only enabled tools. `false`: only disabled tools. Omit: all tools. */
  enabled?: boolean;
}

/** Options for request methods other than tool calls. */
export interface RequestOptions {
  /** Abort the request. */
  signal?: AbortSignal;
  /** Timeout for this request in milliseconds. */
  timeoutMs?: number;
}

/** Options for `mcp.config()`. */
export interface McpConfigOptions {
  /** Key under `mcpServers`. Default `"portless"`. */
  name?: string;
  /** Agent to attribute MCP calls to. Defaults to the client's `agent`, if any. */
  agent?: string;
}

/** One MCP server entry in an MCP client config. */
export interface McpServerConfig {
  /** Streamable HTTP endpoint: `${baseUrl}/api/v1/mcp`. */
  url: string;
  /** Headers the MCP client must send. **Contains the secret API key.** */
  headers: {
    /** `Bearer pl_live_...` — the secret API key. */
    Authorization: string;
    /** Optional agent attribution. */
    "X-Portless-Agent"?: string;
  };
}

/**
 * MCP client configuration (Claude, Cursor, ...).
 * **This object contains your secret API key.** Do not commit it, log it, or send it to a browser.
 */
export interface McpClientConfig {
  /** Server entries keyed by name. */
  mcpServers: Record<string, McpServerConfig>;
}
