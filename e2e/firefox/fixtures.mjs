// Loopback fixtures for the reproduction harness: a page server and a proxy in front of the
// development instance that can delay, hang or fail chosen requests.
import { createHash } from "node:crypto";
import http from "node:http";
import zlib from "node:zlib";

/** A distinct 96×96 noise PNG for each n; the same n always gives the same bytes. */
export function png(n) {
  let seed = (n * 2654435761 + 12345) >>> 0;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;
  const size = 96;
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size * 3; x++) rows[y * (size * 3 + 1) + 1 + x] = next();
  const chunk = (type, data) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const sha1 = (bytes) => createHash("sha1").update(bytes).digest("hex");

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

/**
 * /page/<n>.html shows the image /img/<n>.png, and with ?also=<m> the image /img/<m>.png
 * after it (T-014). Every image served is remembered, and every
 * image request is logged with its method, its Referer and whether it carried a header
 * named X-Nekomaru-*. With `state.hangHead` set, HEAD requests for images get no answer.
 */
export async function startPageServer() {
  const served = new Set();
  const state = { hangHead: false };
  const requests = [];
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    const m = /^\/(page|img)\/(\d+)\.(html|png)$/.exec(req.url.split("?")[0]);
    if (m?.[1] == "img") {
      requests.push({
        at: Date.now(),
        method: req.method,
        path: req.url,
        referer: req.headers.referer,
        marked: Object.keys(req.headers).some((h) => h.startsWith("x-nekomaru-")),
      });
      if (req.method == "HEAD" && state.hangHead) return; // never answers
    }
    if (!m) {
      res.writeHead(404).end();
      return;
    }
    const n = Number(m[2]);
    let body, type;
    if (m[1] == "page") {
      const also = /[?&]also=(\d+)/.exec(req.url)?.[1];
      body = Buffer.from(
        `<!doctype html><title>Page ${n}</title><h1>Page ${n}</h1><img src="/img/${n}.png" width="96" height="96">` +
          (also ? `<p>Another image</p><img src="/img/${also}.png" width="96" height="96">` : ""),
      );
      type = "text/html; charset=utf-8";
    } else {
      body = png(n);
      served.add(sha1(body));
      type = "image/png";
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": body.length });
    res.end(req.method == "HEAD" ? undefined : body);
  });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  const port = await listen(server);
  return {
    origin: `http://127.0.0.1:${port}`,
    served,
    state,
    requestsSince: (t) => requests.filter((r) => r.at >= t),
    close: () => {
      for (const s of sockets) s.destroy();
      server.close();
    },
  };
}

const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "host"]);

/**
 * A proxy to the instance. `rules` is a list of { method, path (RegExp), action: "delay" |
 * "hang" | "status", seconds, status }; the first match applies. `log` records
 * "<method> <path> -> <outcome>" for each request, without headers or bodies.
 */
export async function startProxy(instance) {
  const target = new URL(instance);
  const state = { rules: [], log: [] };
  const sockets = new Set();
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const path = req.url.split("?")[0];
    const rule = state.rules.find((r) => (r.method ?? req.method) == req.method && r.path.test(path));
    const entry = { at: Date.now(), line: `${req.method} ${path}` };
    state.log.push(entry);
    if (rule) {
      entry.line += ` -> injected ${rule.action}`;
      if (rule.action == "hang") return; // never answers
      if (rule.action == "delay") await new Promise((r) => setTimeout(r, rule.seconds * 1000));
      if (rule.action == "status") {
        const blob = JSON.stringify({
          name: "InjectedError",
          title: "Injected",
          description: `Injected HTTP ${rule.status}.`,
        });
        res
          .writeHead(rule.status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" })
          .end(blob);
        return;
      }
    }
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !HOP.has(k)));
    const upstream = http.request(
      { host: target.hostname, port: target.port, method: req.method, path: req.url, headers },
      (up) => {
        const out = Object.fromEntries(Object.entries(up.headers).filter(([k]) => !HOP.has(k)));
        entry.line += ` -> ${up.statusCode}`;
        res.writeHead(up.statusCode, out);
        up.pipe(res);
      },
    );
    upstream.on("error", () => res.writeHead(502).end());
    upstream.end(body);
  });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  const port = await listen(server);
  return {
    origin: `http://127.0.0.1:${port}`,
    state,
    since: (t) => state.log.filter((e) => e.at >= t).map((e) => e.line),
    close: () => {
      for (const s of sockets) s.destroy();
      server.close();
    },
  };
}
