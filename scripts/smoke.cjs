// CJS smoke test of the BUILT package (resolved through package.json "exports").
const assert = require("node:assert/strict");
const { Portless, AuthenticationError, VERSION } = require("@portlesslabs/sdk");

const fakeFetch = async () =>
  new Response(JSON.stringify({ servers: [] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

(async () => {
  const portless = new Portless({ apiKey: "pl_live_smoke_test", fetch: fakeFetch });
  assert.deepEqual(await portless.servers.list(), []);
  assert.throws(() => new Portless({ apiKey: "nope" }), AuthenticationError);
  assert.ok(!JSON.stringify(portless).includes("pl_live_smoke_test"));
  console.log(`CJS smoke ok (v${VERSION})`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
