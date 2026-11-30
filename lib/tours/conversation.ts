import "server-only";
import { z } from "zod";
import { database } from "@/lib/db";
import { can } from "@/lib/auth/roles";
import type { CurrentUser } from "@/lib/auth/session";
import { HttpError } from "@/lib/hub/security";
import { auditContext, auditQuery } from "@/lib/audit";

export const messageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  clientId: z.uuid(),
});
export async function conversationAccess(id: string, user: CurrentUser | null) {
  if (!user)
    throw new HttpError(401, "Sign in to open your booking conversation.");
  const b = (
    await database()`SELECT user_id FROM tour_bookings WHERE id=${id}`
  )[0];
  if (!b || (b.user_id !== user.id && !can(user.role, "bookings.manage")))
    throw new HttpError(404, "Booking not found.");
  return { user, team: can(user.role, "bookings.manage") };
}
export async function bookingMessages(id: string) {
  // Recent bounded window in chronological order; no email, phone or internal notes.
  return (
    await database()`SELECT id::text,author_kind AS author,body,created_at FROM tour_booking_messages WHERE booking_id=${id} ORDER BY id DESC LIMIT 100`
  ).reverse();
}
export async function sendBookingMessage(
  id: string,
  user: CurrentUser | null,
  raw: unknown,
) {
  const access = await conversationAccess(id, user),
    m = messageSchema.parse(raw),
    sql = database();
  const ctx = await auditContext();
  const insert = sql`INSERT INTO tour_booking_messages(booking_id,author_id,author_kind,body,client_id) VALUES(${id},${access.user.id},${access.team ? "team" : "client"},${m.body},${m.clientId}) ON CONFLICT(booking_id,author_id,client_id) DO NOTHING`;
  if (access.team)
    await sql.transaction([
      insert,
      auditQuery(access.user, ctx, "booking.message", id, {
        clientId: m.clientId,
      }),
    ]);
  else await insert;
  return { ok: true };
}
