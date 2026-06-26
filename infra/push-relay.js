// Sotto push relay. Deployed on a host with open egress (hq), it forwards
// already-encrypted, VAPID-signed Web Push requests built by the Sotto server
// (which runs on a host that cannot reach FCM/Mozilla push endpoints directly).
//
// The relay is dumb and content-blind: it sees an opaque ciphertext body and
// signed headers, never plaintext, subscription keys, or the VAPID private key.
//
// Run: PORT=3092 RELAY_KEY=<shared-secret> node push-relay.js
// Lock down: only the Sotto server should know RELAY_KEY.

const http = require("node:http");

const PORT = Number(process.env.PORT || 3092);
const RELAY_KEY = process.env.RELAY_KEY || "";

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }
  if (req.method !== "POST" || req.url !== "/relay") {
    res.writeHead(404); res.end(); return;
  }
  if (RELAY_KEY && req.headers["x-relay-key"] !== RELAY_KEY) {
    res.writeHead(401); res.end("unauthorized"); return;
  }
  let body = "";
  req.on("data", c => { body += c; if (body.length > 256 * 1024) req.destroy(); });
  req.on("end", async () => {
    try {
      const { endpoint, method, headers, body: b64 } = JSON.parse(body);
      if (!endpoint || typeof endpoint !== "string") { res.writeHead(400); res.end("bad request"); return; }
      const upstream = await fetch(endpoint, {
        method: method || "POST",
        headers: headers || {},
        body: b64 ? Buffer.from(b64, "base64") : undefined
      });
      res.writeHead(upstream.status, { "content-type": "text/plain" });
      res.end(String(upstream.status));
    } catch (e) {
      res.writeHead(502); res.end("relay error");
    }
  });
});

server.listen(PORT, () => console.log(`sotto push-relay on :${PORT}`));
