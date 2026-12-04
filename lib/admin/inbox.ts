import "server-only";
import { database } from "@/lib/db";
import { likePattern, PAGE_SIZE } from "./list";
export async function ownerInbox(
  actor: { id: string; role: string },
  q = "",
  filter = "all",
  page = 1,
) {
  const sql = database(),
    like = likePattern(q);
  return sql`
    WITH inbox AS (
      SELECT r.id,'itinerary' AS kind,r.guest->>'name' AS name,r.guest->>'email' AS email,r.status,
        p.data->>'startDate' AS date,r.payment_status AS payment,r.paid_minor,r.currency,
        COALESCE(m.created_at,r.created_at) AS updated_at,m.body AS last_message,
        (COALESCE(m.actor,'client')='client' AND r.status NOT IN ('completed','cancelled')) AS needs_reply
      FROM hub_requests r JOIN hub_plans p ON p.id=r.plan_id
      LEFT JOIN LATERAL (SELECT actor,body,created_at FROM hub_messages WHERE request_id=r.id AND visibility='client' ORDER BY id DESC LIMIT 1) m ON true
      WHERE (${actor.role === "owner"} OR r.assigned_to=${actor.id})
      UNION ALL
      SELECT b.id,'tour',b.contact->>'name',b.email,b.status,b.start_date::text,
        CASE WHEN b.paid_minor>b.refunded_minor THEN 'payment recorded' ELSE 'payment to arrange' END,b.paid_minor-b.refunded_minor,b.currency,
        COALESCE(m.created_at,b.created_at),m.body,
        (COALESCE(m.author_kind,'client')='client' AND b.status NOT IN ('completed','cancelled','refunded','expired'))
      FROM tour_bookings b LEFT JOIN LATERAL (SELECT author_kind,body,created_at FROM tour_booking_messages WHERE booking_id=b.id ORDER BY id DESC LIMIT 1) m ON true
    ) SELECT *,count(*) OVER()::int AS total FROM inbox
      WHERE (${q}='' OR name ILIKE ${like} OR email ILIKE ${like} OR id ILIKE ${like})
      AND (${filter}='all' OR (${filter}='reply' AND needs_reply) OR (${filter}='active' AND status NOT IN ('completed','cancelled','refunded','expired')))
      ORDER BY needs_reply DESC,updated_at DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`;
}
