import { rewrite, errorStatus } from "../lib/rewrite.js";

export async function POST(request) {
  try {
    const raw = await request.text();
    if (raw.length > 200000) return Response.json({ error: "Request too large" }, { status: 413 });
    return Response.json(await rewrite(JSON.parse(raw)));
  } catch (err) {
    const [status, error] = errorStatus(err);
    return Response.json({ error }, { status });
  }
}
