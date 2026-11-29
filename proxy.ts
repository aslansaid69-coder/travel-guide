import { NextResponse, type NextRequest } from "next/server";
import {
  NEON_AUTH_SESSION_DATA_COOKIE_NAME,
  validateSessionData,
} from "@neon/auth/server";
import { getAuth } from "@/lib/auth/server";
import { ownerEmails } from "@/lib/auth/owner";
import { can, protectedArea, roleFromDatabase, type Role } from "@/lib/auth/roles";
import { database } from "@/lib/db";

/**
 * First line of defence for private pages (Next.js 16 `proxy`, Node.js runtime).
 * 1. Neon Auth's own middleware validates — and refreshes — the session and redirects
 *    signed-out visitors to /auth/sign-in?next=… (the supported way to read auth in proxy).
 * 2. For /admin/**, the role is checked from the signed session_data cookie + staff_roles.
 * Pages, route handlers and server actions re-check permissions on the server
 * (lib/auth/session.ts), so a cookie that cannot be read here never grants access.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const area = protectedArea(pathname);
  if (!area) return NextResponse.next();
  const signIn = new URL("/auth/sign-in", request.url);
  signIn.searchParams.set("next", pathname + search);

  let response: NextResponse;
  try {
    response = await getAuth().middleware({ loginUrl: "/auth/sign-in" })(request);
  } catch {
    signIn.searchParams.set("error", "unavailable");
    return NextResponse.redirect(signIn);
  }
  // Signed out: keep Neon's cookie clean-up, but send the visitor back here after sign-in.
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location") || "";
    if (new URL(location, request.url).pathname === "/auth/sign-in") {
      const redirect = NextResponse.redirect(signIn);
      for (const c of response.headers.getSetCookie()) redirect.headers.append("Set-Cookie", c);
      return redirect;
    }
    return response;
  }

  if (area === "admin") {
    const role = await roleFromCookie(request);
    if (role && !can(role, "admin.access"))
      return NextResponse.redirect(new URL("/account?denied=1", request.url));
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

/** Role from the signed session cookie; null when it cannot be verified here (the layout decides). */
async function roleFromCookie(request: NextRequest): Promise<Role | null> {
  const raw = request.cookies.get(NEON_AUTH_SESSION_DATA_COOKIE_NAME)?.value;
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!raw || !secret) return null;
  try {
    const result = await validateSessionData(raw, secret);
    const user = result.valid ? result.payload?.user : null;
    if (!user?.id || !user.email || !user.emailVerified) return null;
    if (ownerEmails().includes(user.email.toLowerCase())) return "owner";
    const rows = await database()`SELECT role FROM staff_roles WHERE user_id=${user.id}`;
    const stored = roleFromDatabase(rows[0]?.role as string | undefined);
    return stored === "owner" ? "tourist" : stored;
  } catch {
    return null;
  }
}

export const config = {
  matcher: ["/admin/:path*", "/account/:path*", "/guide", "/bookings/:path*"],
};
