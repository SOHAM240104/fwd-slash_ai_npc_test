/**
 * Optional dev proxy: keeps Fwdslash API keys off the browser and avoids CORS.
 *
 * Usage:
 *   FWDSLASH_UPSTREAM_URL="https://YOUR-FWDSSLASH-AGENT-ENDPOINT" \
 *   FWDSLASH_API_KEY="..." \
 *   node server/brain-proxy.mjs
 *
 * Then in `.env.local`:
 *   VITE_FWDSLASH_BRAIN_URL=http://localhost:8787/brain
 *
 * If FWDSLASH_UPSTREAM_URL is unset, the proxy echoes a local mock response (for wiring tests).
 */

import http from "node:http";

const PORT = Number(process.env.BRAIN_PROXY_PORT ?? 8787);
const upstream = process.env.FWDSLASH_UPSTREAM_URL ?? "";
const apiKey = process.env.FWDSLASH_API_KEY ?? "";

const mockBrain = () =>
  JSON.stringify({
    direction: ["left", "right", "up", "down"][Math.floor(Math.random() * 4)],
    reason: "mock proxy (set FWDSLASH_UPSTREAM_URL to hit Fwdslash)",
  });

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    res.end();
    return;
  }

  if (req.method !== "POST" || req.url !== "/brain") {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }

  let body = "";
  for await (const chunk of req) {
    body += chunk;
  }

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json");

  if (!upstream) {
    res.writeHead(200);
    res.end(mockBrain());
    return;
  }

  try {
    const r = await fetch(upstream, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body,
    });
    const text = await r.text();
    res.writeHead(r.status);
    res.end(text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    res.writeHead(502);
    res.end(JSON.stringify({ error: "Upstream fetch failed", detail: msg }));
  }
});

server.listen(PORT, () => {
  console.log(`Brain proxy listening on http://localhost:${PORT}/brain`);
  if (!upstream) {
    console.log("FWDSLASH_UPSTREAM_URL not set — returning mock JSON responses.");
  }
});
