
  
<h2 align="center">
  The official TypeScript client for the
  <a href="https://www.initpbj.dev">Portless</a> MCP gateway.
</h2>

<p align="center">
  <img 
    src="https://purple-above-mite-195.mypinata.cloud/ipfs/bafybeifu4iz2g6dodnjmp44axjqpdyhuuw6bfr3mzf4qziags2m25n6pni"
    alt="Portless"
    width="100%"
  />
</p>

<p align="center">
  Call any MCP tool through one endpoint, with types, retries and safe defaults built in.
</p>

  

<p  align="center">
<a  href="https://www.npmjs.com/package/@portlesslabs/sdk"><img  alt="npm"  src="https://img.shields.io/npm/v/@portlesslabs/sdk?style=flat-square&color=10b981&label=npm"></a>
<a  href="https://github.com/portlesslabs/sdk-js/actions/workflows/ci.yml"><img  alt="CI"  src="https://img.shields.io/github/actions/workflow/status/portlesslabs/sdk-js/ci.yml?branch=main&style=flat-square&label=CI"></a>
<a  href="https://bundlejs.com/?q=@portlesslabs/sdk"><img  alt="bundle size"  src="https://img.shields.io/bundlejs/size/@portlesslabs/sdk?style=flat-square&color=3b82f6"></a>
<a  href="./src/types.ts"><img  alt="TypeScript"  src="https://img.shields.io/badge/TypeScript-ready-3178c6?style=flat-square&logo=typescript&logoColor=white"></a>
<a  href="./package.json"><img  alt="zero dependencies"  src="https://img.shields.io/badge/dependencies-0-10b981?style=flat-square"></a>
<a  href="./LICENSE"><img  alt="MIT license"  src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square"></a>
</p>

  

<p  align="center">

<a  href="https://www.initpbj.dev/docs"><b>Documentation</b></a> •

<a  href="#quickstart"><b>Quickstart</b></a> •

<a  href="./examples"><b>Examples</b></a> •

<a  href="#api-reference"><b>API reference</b></a> •

<a  href="./CHANGELOG.md"><b>Changelog</b></a>

</p>

  

<br>

  

## ⚡ At a glance

  

<table>

<tr>

<th  width="50%">Install</th>

<th  width="50%">Configure</th>

</tr>

<tr>

<td  valign="top">

  

```sh

npm  install  @portlesslabs/sdk

```

  

</td>

<td  valign="top">

  

```sh

export  PORTLESS_API_KEY=pl_live_...

```

  

</td>

</tr>

<tr>

<th>Call a tool</th>

<th>What you get back</th>

</tr>

<tr>

<td  valign="top">

  

```ts

import  { Portless }  from  "@portlesslabs/sdk";

  

const  portless = new  Portless();

  

const  call = await  portless.tools.call(

"github.get_issue",

{ owner:  "acme", repo:  "app", issue_number:  1  },

);

  

console.log(call.json());

```

  

</td>

<td  valign="top">

  

```jsonc

{

"number": 1,

"title": "Bug",

"state": "open"

}

// plus: call.text, call.isError,

// call.latencyMs, call.result

```

  

</td>

</tr>

</table>

  

## ✨ Highlights

  

<table>

<tr>

<td  width="33%"  valign="top">

<h4>🔒 Typed end to end</h4>

Every request and response matches the gateway's <code>/api/v1</code> contract. No <code>any</code> anywhere.

</td>

<td  width="33%"  valign="top">

<h4>🪶 Zero dependencies</h4>

About 8 KB gzipped. Ships ESM, CJS and <code>.d.ts</code>.

</td>

<td  width="33%"  valign="top">

<h4>🌍 Runs everywhere</h4>

Node.js 18+, Bun, Deno, Cloudflare Workers and Vercel Edge.

</td>

</tr>

<tr>

<td  width="33%"  valign="top">

<h4>🛡️ Safe by default</h4>

Tool calls are never retried unless you opt in. Your key never appears in errors or logs.

</td>

<td  width="33%"  valign="top">

<h4>🔁 Resilient reads</h4>

Timeouts, cancellation, and backoff with jitter that honours <code>Retry-After</code>.

</td>

<td  width="33%"  valign="top">

<h4>🔌 MCP-ready</h4>

One line generates config for Claude, Cursor and VS Code.

</td>

</tr>

</table>

  

## 📚 Contents

  

<table>

<tr>

<td  valign="top">

  

**Getting started**

- [What is Portless?](#what-is-portless)

- [Install](#install)

- [Quickstart](#quickstart)

  

**Guides**

- [Calling tools](#calling-tools)

- [Agent attribution](#agent-attribution)

- [Servers & tools](#servers-and-tools)

- [Using with MCP clients](#mcp-clients)

  

</td>

<td  valign="top">

  

**Going to production**

- [Error handling](#error-handling)

- [Timeouts, retries & cancellation](#timeouts-retries)

- [Runtimes](#runtimes)

  

**Reference**

- [Configuration](#configuration)

- [API reference](#api-reference)

- [Limitations](#limitations)

- [Contributing, security & license](#contributing)

  

</td>

</tr>

</table>

  

<a  id="what-is-portless"></a>

  

## 🧭 What is Portless?

  

[Portless](https://www.initpbj.dev) is an open-source gateway for the [Model Context Protocol](https://modelcontextprotocol.io) (MCP).

  

1.  **Register** your MCP servers in the dashboard and choose which tools are switched on.

2.  **Create** an API key, and optionally name your agents.

3.  **Call** tools through one endpoint. Portless routes each call to the right server, adds that server's stored credentials, and logs it on the **Activity** page.

  

```mermaid

flowchart LR

A["🤖 Your agent<br/>(this SDK)"] -->|"tools.call()"| G{{"Portless gateway<br/>auth · credentials · logs"}}

C["💬 Claude / Cursor / VS Code"] -->|MCP| G

G --> S1["GitHub MCP"]

G --> S2["Linear MCP"]

G --> S3["Your MCP server"]

```

  

This SDK is a thin client for the gateway's HTTP API. It never talks to your MCP servers directly. 👉 [Read the docs](https://www.initpbj.dev/docs)

  

<a  id="install"></a>

  

## 📦 Install

  

```sh

npm  install  @portlesslabs/sdk

```

  

<details>

<summary>pnpm · yarn · bun</summary>

  

```sh

pnpm  add  @portlesslabs/sdk

yarn  add  @portlesslabs/sdk

bun  add  @portlesslabs/sdk

```

  

</details>

  

<a  id="quickstart"></a>

  

## 🚀 Quickstart

  

**1.** Create an API key in the [Portless dashboard](https://www.initpbj.dev). It starts with `pl_live_`.

  

**2.** Put it in your environment:

  

```sh

export  PORTLESS_API_KEY=pl_live_...

```

  

**3.** List your tools and call one:

  

```ts

import  { Portless }  from  "@portlesslabs/sdk";

  

const  portless = new  Portless(); // reads PORTLESS_API_KEY

  

const  tools = await  portless.tools.list({ enabled:  true  });

console.log(tools.map((t) =>  t.tool)); // ["github.get_issue", ...]

  

const  call = await  portless.tools.call("github.get_issue", { owner:  "acme", repo:  "app", issue_number:  1  });

console.log(call.text);

```

  

> [!TIP]

> More runnable examples are in [`examples/`](./examples).

  

<a  id="calling-tools"></a>

  

## 🛠 Calling tools

  

Tools are named **`namespace.tool`**, using the namespace you gave the server in the dashboard. The MCP style `namespace__tool` works too. The SDK checks the name before sending anything.

  

| | Tool ran but failed (`isError: true`) |

| ---------------- | ------------------------------------------------------- |

| `tools.call()` | ✅ resolves, so check `call.isError` |

| `tools.run()` | ❌ throws `ToolExecutionError` (see `error.toolCall`) |

  

```ts

import  { Portless, ToolExecutionError }  from  "@portlesslabs/sdk";

  

const  portless = new  Portless();

  

// call(): you inspect the result

const  call = await  portless.tools.call("github.get_issue", { owner:  "acme", repo:  "app", issue_number:  1  });

if (call.isError) {

console.error("tool failed:", call.text);

}  else  {

console.log(call.text); // all text parts, joined with "\n"

const  issue  = call.json<{ title:  string }>(); // structuredContent, or JSON.parse(text)

console.log(issue.title, call.latencyMs);

console.log(call.result.content); // raw MCP content blocks

}

  

// run(): failures become exceptions

try  {

const  ok  =  await portless.tools.run("github.get_issue", { owner:  "acme", repo:  "app", issue_number:  1 });

console.log(ok.json());

}  catch (error) {

if (error instanceof  ToolExecutionError) console.error(error.toolCall.text);

else  throw error;

}

```

  

> [!NOTE]

> A tool that runs and fails still gets **HTTP 200** from the gateway. `isError` is how you tell. Problems at the gateway itself, such as a disabled tool, an unknown tool or a server that's down, always throw a [`PortlessError`](#error-handling).

>

>  `json<T>()` doesn't validate the data; `T` is only a type hint. Validate untrusted output yourself.

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="agent-attribution"></a>

  

## 🏷 Agent attribution

  

Name your agents in the dashboard, then say which agent is calling. Each call then shows that agent on the **Activity** page. The gateway ignores names it doesn't know.

  

```ts

import  { Portless }  from  "@portlesslabs/sdk";

  

const  portless = new  Portless({ agent:  "ci-bot"  }); // default for every request

  

await  portless.tools.call("github.get_issue", { owner:  "acme", repo:  "app", issue_number:  1  }, { agent:  "cursor"  }); // per-call override wins

  

const  me = await  portless.me();

console.log(me.agentId); // resolved agent id, or null

```

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="servers-and-tools"></a>

  

## 🗂 Listing and syncing servers & tools

  

```ts

const  servers = await  portless.servers.list();

for (const  s  of  servers) console.log(s.namespace, s.transport, s.status);

  

// Re-read a server's tool list after changing it upstream

const { added, updated, missing } = await  portless.servers.sync("srv_123");

console.log(added, updated, missing); // e.g. ["github.list_prs"]

  

const  all = await  portless.tools.list();

const  enabled = await  portless.tools.list({ enabled:  true  });

const  disabled = await  portless.tools.list({ enabled:  false  });

console.log(all.length, enabled.length, disabled.length);

```

  

`credentialHeaders` lists header **names** only. The gateway never returns credential values.

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="mcp-clients"></a>

  

## 🔌 Using with MCP clients

  

Claude, Cursor and VS Code can connect straight to the gateway's MCP endpoint, where tools appear as `namespace__tool`. The SDK builds the config for you:

  

```ts

import  { Portless }  from  "@portlesslabs/sdk";

  

const  portless = new  Portless();

console.log(portless.mcp.url); // https://www.initpbj.dev/api/v1/mcp

  

const  config = portless.mcp.config({ name:  "portless", agent:  "cursor"  });

```

  

> [!WARNING]

>  **The config contains your secret API key.** Save it only in a local, git-ignored file. Never commit it, log it, or paste it into an issue. [`examples/mcp-config.ts`](./examples/mcp-config.ts) prints a redacted copy unless you pass `--reveal`.

  

<details>

<summary><b>Cursor</b> · <code>~/.cursor/mcp.json</code> (and other <code>mcpServers</code> clients)</summary>

  

```json

{

"mcpServers": {

"portless": {

"url": "https://www.initpbj.dev/api/v1/mcp",

"headers": { "Authorization": "Bearer pl_live_...", "X-Portless-Agent": "cursor" }

}

}

}

```

  

</details>

  

<details>

<summary><b>VS Code</b> · <code>.vscode/mcp.json</code></summary>

  

```json

{

"servers": {

"portless": {

"type": "http",

"url": "https://www.initpbj.dev/api/v1/mcp",

"headers": { "Authorization": "Bearer pl_live_..." }

}

}

}

```

  

</details>

  

<details>

<summary><b>Claude</b></summary>

  

Claude Code:

  

```sh

claude  mcp  add  --transport  http  portless  https://www.initpbj.dev/api/v1/mcp  \

--header "Authorization: Bearer pl_live_..."

```

  

Claude Desktop accepts the same URL and header wherever your version lets you add a remote MCP server.

  

</details>

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="error-handling"></a>

  

## 🚨 Error handling

  

Every error extends **`PortlessError`** and carries `status`, `code`, `requestId` and `cause`. The class is chosen by `code` first, then by HTTP status, so codes this version doesn't know about still land in a sensible class.

  

| Class | When | Example codes |

| --------------------- | -------------------------------------- | ---------------------------------------------------------------- |

| `AuthenticationError` | 401, or a missing or bad key at startup | `missing_api_key`, `invalid_api_key` |

| `PermissionError` | 403 | `tool_disabled` |

| `NotFoundError` | 404 | `tool_not_found`, `server_not_found` |

| `ValidationError` | 400 / 405 / 422, or rejected locally | `invalid_request`, `invalid_tool_name`, `invalid_arguments` |

| `UpstreamError` | 501 / 502: your MCP server failed | `transport_not_supported`, `upstream_error`, `upstream_unreachable` |

| `ServerError` | other 5xx | `internal_error`, `credentials_unavailable` |

| `ConnectionError` | no response (DNS, TCP, TLS) | `connection_error` |

| `TimeoutError` | the SDK's `timeoutMs` fired | `timeout` |

| `ToolExecutionError` | only from `tools.run()` on `isError` | `tool_error` |

  

```ts

import  { AuthenticationError, PermissionError, Portless, PortlessError, UpstreamError }  from  "@portlesslabs/sdk";

  

const  portless = new  Portless();

  

try  {

await portless.tools.run("local.read_file", { path:  "README.md" });

}  catch (error) {

if (error instanceof  UpstreamError  && error.code ===  "transport_not_supported") {

console.error("stdio servers can't be reached by the hosted gateway");

} else  if (error instanceof  PermissionError) {

console.error("switch the tool on in the dashboard");

} else  if (error instanceof  AuthenticationError) {

console.error("check PORTLESS_API_KEY");

} else  if (error instanceof  PortlessError) {

console.error(error.name, error.code, error.status, error.requestId);

} else {

throw error;

}

}

```

  

If an error response isn't JSON (for example an HTML 502 page from a proxy), `code` is `http_<status>`. Error messages, `toString()` and `toJSON()`  **never contain your API key**, even if a server echoes it back.

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="timeouts-retries"></a>

  

## ⏱️ Timeouts, retries and cancellation

  

| | Default | Notes |

| --- | --- | --- |

| **Timeout** | 60 s per request | Throws `TimeoutError`, never retried. Can be overridden per call. |

| **Retries for reads** | 2 (3 attempts in total) | `me()`, `servers.list()` and `tools.list()` retry on network errors and 502/503/504, with exponential backoff and jitter (300 ms base, 4 s cap). `Retry-After` takes precedence. |

| **Retries for tool calls** | **off** | A retried `create_issue` could create two issues. Turn on with `retry: true` only for tools you know are safe to repeat. `servers.sync()` is never retried. |

| **Cancellation** | | Pass an `AbortSignal`. The call rejects with the platform `AbortError`, and no retries follow. |

  

```ts

const  controller = new  AbortController();

setTimeout(() =>  controller.abort(), 5_000);

  

const  call = await  portless.tools.call(

"github.get_issue",

{ owner:  "acme", repo:  "app", issue_number:  1  },

{ retry:  true, timeoutMs:  20_000, signal: controller.signal },

);

console.log(call.text);

```

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="runtimes"></a>

  

## 🌍 Runtimes

  

<p>

<img  alt="Node.js"  src="https://img.shields.io/badge/Node.js_18+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">

<img  alt="Bun"  src="https://img.shields.io/badge/Bun-000000?style=for-the-badge&logo=bun&logoColor=white">

<img  alt="Deno"  src="https://img.shields.io/badge/Deno-000000?style=for-the-badge&logo=deno&logoColor=white">

<img  alt="Cloudflare Workers"  src="https://img.shields.io/badge/Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white">

<img  alt="Vercel Edge"  src="https://img.shields.io/badge/Vercel_Edge-000000?style=for-the-badge&logo=vercel&logoColor=white">

</p>

  

| Runtime | Notes |

| --- | --- |

| **Node.js ≥ 18** | Works with both ESM `import` and CJS `require`. |

| **Bun · Deno** | `PORTLESS_API_KEY` is read from the environment (Deno needs `--allow-env`). |

| **Workers · Vercel Edge · Deno Deploy** | Pass `apiKey` from your secrets. See [`examples/edge-runtime.ts`](./examples/edge-runtime.ts). |

| **Browsers** | ⚠️ Works, but don't do it with a real key. |

  

> [!CAUTION]

>  **Never ship a real API key to a browser.** Anyone can read it in devtools and call your tools with your stored credentials. Call Portless from your server or an edge function instead.

  

The SDK uses only `fetch`, `AbortController`, `URL` and `Headers`. It writes nothing to the console and sends no telemetry.

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="configuration"></a>

  

## ⚙️ Configuration reference

  

```ts

import  { Portless }  from  "@portlesslabs/sdk";

  

const  portless = new  Portless({

apiKey:  "pl_live_...", // default: env PORTLESS_API_KEY

baseUrl:  "https://www.initpbj.dev", // default: env PORTLESS_BASE_URL, then production

agent:  "ci-bot", // default X-Portless-Agent

timeoutMs:  60_000, // per request

maxRetries:  2, // for reads only

fetch: globalThis.fetch, // custom fetch (tests, proxies)

headers: { "X-Trace-Id":  "abc" }, // extra headers, can't override Authorization

});

console.log(portless.baseUrl);

```

  

| Option | Type | Default | Env var |

| --- | --- | --- | --- |

| `apiKey` | `string` | none, so the constructor throws `missing_api_key` | `PORTLESS_API_KEY` |

| `baseUrl` | `string` | `https://www.initpbj.dev` | `PORTLESS_BASE_URL` |

| `agent` | `string` | none | none |

| `timeoutMs` | `number` | `60000` | none |

| `maxRetries` | `number` | `2` | none |

| `fetch` | `(url, init?) => Promise<Response>` | global `fetch` | none |

| `headers` | `Record<string, string>` | `{}` | none |

  

Explicit options win over environment variables. `console.log(portless)` and `JSON.stringify(portless)` show the key as `pl_live_****`.

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="api-reference"></a>

  

## 📖 API reference

  

| Member | Returns |

| --- | --- |

| `new Portless(options?)` | `Portless` |

| `portless.me(opts?)` | `Promise<Me>` |

| `portless.servers.list(opts?)` | `Promise<Server[]>` |

| `portless.servers.sync(serverId, opts?)` | `Promise<SyncResult>` |

| `portless.tools.list({ enabled? }?)` | `Promise<Tool[]>` |

| `portless.tools.call(tool, args?, options?)` | `Promise<ToolCall>` |

| `portless.tools.run(tool, args?, options?)` | `Promise<ToolCall>`, throws on `isError` |

| `portless.mcp.url` | `string` |

| `portless.mcp.config({ name?, agent? }?)` | `McpClientConfig` ⚠️ contains the key |

| `parseToolName(name)` | `{ namespace, name, qualified }` |

  

<details>

<summary>Option and result types</summary>

  

-  `RequestOptions` = `{ signal?: AbortSignal; timeoutMs?: number }`

-  `CallOptions` = `{ agent?: string; signal?: AbortSignal; timeoutMs?: number; retry?: boolean }`

-  `ToolCall` = `{ tool; latencyMs; result: CallToolResult; isError: boolean; text: string; json<T>(): T }`

  

Also exported: `Me`, `Server`, `Tool`, `ToolServer`, `SyncResult`, `CallToolResult`, `ContentBlock` (`TextContent`, `ImageContent`, `AudioContent`, `ResourceLinkContent`, `EmbeddedResourceContent`, `UnknownContent`), `PortlessOptions`, `ListToolsOptions`, `McpClientConfig`, `Transport`, `ServerStatus`, `FetchLike`. Every type has TSDoc.

  

</details>

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="limitations"></a>

  

## ⚠️ Limitations

  

-  **stdio servers:** the hosted gateway can't start local processes, so calls to them fail with `UpstreamError` (`transport_not_supported`).

-  **Gateway timeouts:** about 10 s to connect, about 30 s per upstream call and about 60 s per request. Slow upstreams fail at the gateway before the SDK's own timeout.

-  **No caching:** responses are `Cache-Control: no-store`.

-  **No MCP protocol in the SDK:** for streaming, resources and prompts, use a real MCP client with `portless.mcp.url`.

  

<p  align="right"><sub><a  href="#top">↑ back to top</a></sub></p>

  

<a  id="contributing"></a>

  

## 🤝 Contributing, security and license

  

-  **Contributing:** see [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, tests and releases.

-  **Security:** report vulnerabilities privately as described in [SECURITY.md](./SECURITY.md). **Never paste API keys into issues.**

-  **License:** [MIT](./LICENSE) © Portless Labs

  

---

  

<div  align="center">

<sub>Built with ❤️ by <a  href="https://www.initpbj.dev">Portless Labs</a> · <a  href="#top">Back to top ↑</a></sub>

</div>