/**
 * `@portlesslabs/sdk`: the official TypeScript client for the Portless MCP gateway.
 *
 * This file only re-exports the public API.
 *
 * @packageDocumentation
 */

// Client
export { API_KEY_PREFIX, DEFAULT_BASE_URL, Portless, type PortlessDescription } from "./client";
export type { McpResource } from "./resources/mcp";
export type { ServersResource } from "./resources/servers";
export type { ToolsResource } from "./resources/tools";

// Errors
export {
  AuthenticationError,
  ConnectionError,
  NotFoundError,
  PermissionError,
  PortlessError,
  type PortlessErrorOptions,
  ServerError,
  TimeoutError,
  ToolExecutionError,
  UpstreamError,
  ValidationError,
} from "./errors";

// Results and helpers
export { ToolCall } from "./tool-call";
export { type ParsedToolName, parseToolName } from "./tool-name";
export { VERSION } from "./version";

// API types
export type {
  AudioContent,
  CallOptions,
  CallToolResult,
  ContentBlock,
  EmbeddedResourceContent,
  FetchLike,
  ImageContent,
  ListToolsOptions,
  McpClientConfig,
  McpConfigOptions,
  McpServerConfig,
  Me,
  PortlessOptions,
  RequestOptions,
  ResourceContents,
  ResourceLinkContent,
  Server,
  ServerStatus,
  SyncResult,
  TextContent,
  Tool,
  ToolCallResponse,
  ToolServer,
  Transport,
  UnknownContent,
} from "./types";
