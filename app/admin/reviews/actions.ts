"use server";
import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/session";
import { recordAudit } from "@/lib/audit";
import { deleteReview, moderateReview } from "@/lib/reviews/store";
import { back, failure, formObject, isRedirect } from "@/lib/admin/form";
import { database } from "@/lib/db";
import { z } from "zod";
import { auditContext, auditQuery } from "@/lib/audit";

export async function moderate(formData: FormData) {
  try {
    const actor = await authorize("reviews.moderate");
    const r = await moderateReview(formObject(formData), actor.id);
    await recordAudit(actor, `review.${r.status}`, r.id, { placeId: r.placeId, note: r.note });
    await refreshPlace(r.placeId);
  } catch (error) {
    if (isRedirect(error)) throw error;
    back("/admin/reviews", failure(error), "bad");
  }
  back("/admin/reviews", "Review updated.");
}

async function refreshPlace(placeId: string) {
  const slug = (await database()`SELECT COALESCE(NULLIF(data->>'slug',''), id) AS s FROM hub_catalog WHERE id=${placeId}`)[0]?.s;
  if (slug) revalidatePath(`/places/${String(slug)}`);
}

export async function remove(formData: FormData) {
  try {
    const actor = await authorize("reviews.moderate");
    const id = String(formData.get("id") || "");
    const placeId = await deleteReview(id);
    await recordAudit(actor, "review.delete", id, { placeId });
    await refreshPlace(placeId);
  } catch (error) {
    if (isRedirect(error)) throw error;
    back("/admin/reviews", failure(error), "bad");
  }
  back("/admin/reviews", "Review deleted.");
}

const bulkSchema = z.object({
  action: z.enum(["approved", "rejected", "delete"]),
  ids: z.array(z.string().trim().min(1).max(60)).min(1, "tick at least one review").max(200),
  back: z.string().regex(/^\/admin\/reviews(\?[\w=&%.+-]*)?$/).catch("/admin/reviews"),
});

/** Approve / hide / delete several reviews at once (one audit entry, atomic). */
export async function bulkReviews(formData: FormData) {
  let to = "/admin/reviews";
  let n = 0;
  let action = "";
  try {
    const actor = await authorize("reviews.moderate");
    const v = bulkSchema.parse({
      action: formData.get("action"),
      ids: formData.getAll("ids").map(String),
      back: formData.get("back"),
    });
    to = v.back;
    action = v.action;
    const sql = database();
    const [rows] = await sql.transaction([
      v.action === "delete"
        ? sql`DELETE FROM place_reviews WHERE id::text = ANY(${v.ids}) RETURNING place_id`
        : sql`UPDATE place_reviews SET status=${v.action},moderated_by=${actor.id},moderated_at=now(),updated_at=now() WHERE id::text = ANY(${v.ids}) RETURNING place_id`,
      auditQuery(actor, await auditContext(), `review.bulk.${v.action}`, v.ids.slice(0, 20).join(","), { count: v.ids.length }),
    ]);
    n = rows.length;
    for (const placeId of new Set(rows.map((r) => String(r.place_id)))) await refreshPlace(placeId);
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(to, failure(error), "bad");
  }
  const word = action === "approved" ? "approved" : action === "rejected" ? "hidden" : "deleted";
  back(to, `${n} review${n === 1 ? "" : "s"} ${word}.`);
}
