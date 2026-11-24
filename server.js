// Local server: `npm start`. On Vercel, api/rewrite.js and proxy.js do this job.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rewrite, errorStatus } from "./lib/rewrite.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const PORT = Number(process.env.PORT) || 5177;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

function send(res, status, data, type = "application/json") {
  res.writeHead(status, { "content-type": `${type}; charset=utf-8` });
  res.end(type === "application/json" ? JSON.stringify(data) : data);
}

http.createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/rewrite") {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 200000) return send(res, 413, { error: "Request too large" });
      }
      return send(res, 200, await rewrite(JSON.parse(raw)));
    }
    if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
    const url = new URL(req.url, "http://x").pathname;
    const file = path.normalize(path.join(PUBLIC, url === "/" ? "index.html" : url));
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: "Forbidden" });
    send(res, 200, await readFile(file), TYPES[path.extname(file)] || "application/octet-stream");
  } catch (err) {
    if (err.code === "ENOENT") return send(res, 404, { error: "Not found" });
    const [status, error] = errorStatus(err);
    send(res, status, { error });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Humanizer on http://localhost:${PORT}`));
