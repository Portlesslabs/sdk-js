/**
 * Agent attribution: every call shows up on the dashboard's Activity page with an agent.
 *
 * Name agents in the dashboard first; unknown names are ignored by the gateway.
 */
import { Portless } from "@portlesslabs/sdk";

// Default agent for every request made by this client.
const portless = new Portless({ agent: "ci-bot" });

const me = await portless.me();
console.log(
  `Requests from this client are attributed to agent: ${me.agentId ?? "(none / unknown name)"}`,
);

const toolName = process.env.PORTLESS_TOOL ?? "github.get_issue";

// Attributed to "ci-bot" (the client default).
const first = await portless.tools.call(toolName, { owner: "acme", repo: "app", issue_number: 1 });
console.log(`call 1 (ci-bot): ${first.latencyMs}ms`);

// A per-call agent overrides the default, e.g. when one service acts for several agents.
const second = await portless.tools.call(
  toolName,
  { owner: "acme", repo: "app", issue_number: 2 },
  { agent: "cursor" },
);
console.log(`call 2 (cursor): ${second.latencyMs}ms`);
