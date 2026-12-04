import { timingSafeEqual } from "node:crypto";
import { runEventsJob } from "@/lib/events-db/job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Anything else is refused. */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const got = Buffer.from(request.headers.get("authorization") || "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const summary = await runEventsJob("cron");
    return Response.json({ ok: true, ...summary });
  } catch {
    return Response.json({ ok: false, error: "Events job failed; see Admin → Events → Job log." }, { status: 500 });
  }
}
