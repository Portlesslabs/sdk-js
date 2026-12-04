// ESM smoke test of the BUILT package (resolved through package.json "exports").
import assert from "node:assert/strict";
import { Portless, PortlessError, ToolCall, VERSION } from "@portlesslabs/sdk";

const requests = [];
const fakeFetch = async (url, init) => {
  requests.push({ url, headers: new Headers(init.headers) });
  return new Response(
    JSON.stringify({ workspace: "smoke", key: { id: "k", name: "n" }, agentId: null }),
    {
      status: 200,
      headers: { "content-type": "application/json" },
    },
  );
};

const portless = new Portless({
  apiKey: "pl_live_smoke_test",
  baseUrl: "https://gw.test/",
  fetch: fakeFetch,
});
const me = await portless.me();
assert.equal(me.workspace, "smoke");
assert.equal(requests[0].url, "https://gw.test/api/v1/me");
assert.equal(requests[0].headers.get("x-portless-client"), `portless-sdk-js/${VERSION}`);
assert.equal(typeof ToolCall, "function");
assert.ok(new PortlessError("x", { code: "c" }) instanceof Error);
assert.ok(!String(portless).includes("pl_live_smoke_test"));
console.log(`ESM smoke ok (v${VERSION})`);
