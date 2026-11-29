import { authorize } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { HttpError } from "@/lib/hub/security";
import { csvRow } from "@/lib/admin/csv";

export const dynamic = "force-dynamic";

/** CSV of all self-service bookings for managers (opens in Excel / Google Sheets). */
export async function GET() {
  try {
    await authorize("bookings.view");
    const rows =
      await database()`SELECT b.id,b.status,b.created_at,b.start_date,b.end_date,b.days,b.adults,b.children,b.email,b.contact->>'name' AS name,b.contact->>'phone' AS phone,g.data->>'name' AS guide,b.currency,b.estimate_min_minor,b.estimate_max_minor,b.amount_due_minor,b.paid_minor,b.refunded_minor,b.language,b.notes FROM tour_bookings b LEFT JOIN guides g ON g.id=b.guide_id ORDER BY b.created_at DESC LIMIT 10000`;
    const major = (v: unknown) => (Number(v || 0) / 100).toFixed(2);
    const lines = [
      csvRow(["Booking", "Status", "Created", "Start", "End", "Days", "Adults", "Children", "Email", "Name", "Phone", "Guide", "Currency", "Estimate min", "Estimate max", "Prepayment", "Paid", "Refunded", "Language", "Notes"]),
      ...rows.map((r) =>
        csvRow([
          r.id, r.status, new Date(String(r.created_at)).toISOString(), String(r.start_date).slice(0, 10), String(r.end_date).slice(0, 10),
          r.days, r.adults, r.children, r.email, r.name, r.phone, r.guide, r.currency,
          major(r.estimate_min_minor), major(r.estimate_max_minor), major(r.amount_due_minor), major(r.paid_minor), major(r.refunded_minor),
          r.language, r.notes,
        ]),
      ),
    ];
    return new Response("﻿" + lines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bookings-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 503;
    return new Response(status === 503 ? "Export unavailable" : "Forbidden", { status });
  }
}
