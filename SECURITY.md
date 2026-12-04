# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report privately through [GitHub Security Advisories](https://github.com/portlesslabs/sdk-js/security/advisories/new) ("Report a vulnerability"). Include:

- affected version(s) of `@portlesslabs/sdk`,
- a description and impact,
- steps to reproduce or a proof of concept.

We aim to acknowledge reports within 3 business days and to ship a fix or mitigation for confirmed issues as quickly as possible. We'll credit you in the advisory unless you prefer not to be named.

## Never share API keys

**Never paste a Portless API key (`pl_live_...`) into an issue, pull request, discussion, log or chat**, not even a revoked one. Replace it with `pl_live_****`. If a key was exposed, revoke it right away in the Portless dashboard and create a new one.

`portless.mcp.config()` returns an object that contains your key. Treat it like a password.

## Supported versions

Security fixes go into the latest minor release line.

## What the SDK does to protect your key

- The key is only sent in the `Authorization` header, to the `baseUrl` you configure.
- It is redacted (`pl_live_****`) from every error message, from `toString()` and `toJSON()`, and from `util.inspect` / `Deno.inspect` output of the client.
- The SDK writes nothing to the console and sends no telemetry.
- Don't use the SDK with a real key in browser code. Call Portless from a server or edge function instead.
