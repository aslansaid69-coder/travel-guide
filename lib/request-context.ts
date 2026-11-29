import { headers } from "next/headers";

/** Client IP and user agent for the audit log (best effort, never trusted for auth). */
export async function requestContext() {
  const h = await headers();
  return {
    ip:
      h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "",
    userAgent: (h.get("user-agent") || "").slice(0, 300),
  };
}
