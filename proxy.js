// Vercel Routing Middleware: HTTP Basic Auth in front of every request (page, assets, API).
import { next } from "@vercel/functions";

// Constant-time compare so response timing does not leak how much of the password matched.
function same(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export default function proxy(request) {
  const user = process.env.HZ_USER, pass = process.env.HZ_PASS;
  // Fail closed: no credentials configured means nobody gets in.
  if (!user || !pass) return new Response("Site login is not configured", { status: 503 });

  const header = request.headers.get("authorization") || "";
  if (header.startsWith("Basic ")) {
    let decoded = "";
    try { decoded = atob(header.slice(6)); } catch {}
    const i = decoded.indexOf(":");
    if (i > -1 && same(decoded.slice(0, i), user) && same(decoded.slice(i + 1), pass)) return next();
  }
  return new Response("Login required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Humanizer", charset="UTF-8"' },
  });
}
