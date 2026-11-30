import "server-only";
import { z } from "zod";
import { database } from "@/lib/db";
import { HttpError } from "@/lib/hub/security";
import { auditContext, auditQuery } from "@/lib/audit";
import type { CurrentUser } from "@/lib/auth/session";
export const instructionsSchema = z.object({
  text: z.string().trim().max(2000).default(""),
});
export const receiptSchema = z.object({
  id: z.uuid(),
  requestId: z.uuid(),
  amountMinor: z.number().int().positive().max(100000000),
  method: z.enum(["cash", "bank-transfer"]),
  reference: z.string().trim().min(1).max(300),
  verified: z.literal(true),
});
export async function paymentInstructions() {
  const r = (
    await database()`SELECT data FROM app_settings WHERE key='offline-payment-instructions'`
  )[0];
  return instructionsSchema.parse(r?.data || {}).text;
}
/** Records an already-received payment. Never initiates a transfer or card charge. */
export async function recordOfflineReceipt(actor: CurrentUser, raw: unknown) {
  if (actor.role !== "owner")
    throw new HttpError(403, "Only the owner records offline receipts.");
  const r = receiptSchema.parse(raw),
    sql = database(),
    ctx = await auditContext();
  const existing = (
    await sql`SELECT request_id,amount_minor FROM platform_cash WHERE id=${r.id}`
  )[0];
  if (
    existing &&
    (existing.request_id !== r.requestId ||
      Number(existing.amount_minor) !== r.amountMinor)
  )
    throw new HttpError(
      409,
      "This receipt reference was already used for a different payment.",
    );
  // Existing database function locks the request, requires a confirmed/approved
  // package, bounds the outstanding balance and deduplicates the receipt ID.
  await sql.transaction([
    sql`SELECT platform_record_cash(${r.id},${r.requestId},${r.amountMinor},${actor.id})`,
    sql`INSERT INTO offline_payment_details(receipt_id,method,reference,recorded_by) VALUES(${r.id},${r.method},${r.reference},${actor.id}) ON CONFLICT DO NOTHING`,
    sql`UPDATE platform_documents SET data=data || jsonb_build_object('method',${r.method}::text,'reference',${r.reference}::text) WHERE id=${r.id} AND NOT (data ? 'method')`,
    auditQuery(actor, ctx, "payment.offline.record", r.requestId, {
      receiptId: r.id,
      amountMinor: r.amountMinor,
      method: r.method,
    }),
  ]);
  return { id: r.id };
}
