"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { auditContext, auditQuery } from "@/lib/audit";
import { back, failure, isRedirect } from "@/lib/admin/form";
import {
  instructionsSchema,
  recordOfflineReceipt,
} from "@/lib/admin/offline-payments";
const path = "/admin/payments/offline";
export async function saveInstructions(f: FormData) {
  try {
    const actor = await authorize("settings.manage"),
      data = instructionsSchema.parse({ text: f.get("text") });
    await database().transaction([
      database()`INSERT INTO app_settings(key,data,updated_by) VALUES('offline-payment-instructions',${JSON.stringify(data)}::jsonb,${actor.id}) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data,updated_by=EXCLUDED.updated_by,updated_at=now()`,
      auditQuery(
        actor,
        await auditContext(),
        "payment.instructions.save",
        "offline-payments",
        { length: data.text.length },
      ),
    ]);
    revalidatePath(path);
  } catch (e) {
    if (isRedirect(e)) throw e;
    back(path, failure(e), "bad");
  }
  back(
    path,
    "Instructions saved. Clients see them privately after approving their quote.",
  );
}
export async function recordReceipt(f: FormData) {
  try {
    const actor = await authorize("settings.manage");
    const amount = z.coerce
      .number()
      .positive()
      .max(1000000)
      .parse(f.get("amount"));
    await recordOfflineReceipt(actor, {
      id: f.get("id"),
      requestId: f.get("requestId"),
      amountMinor: Math.round(amount * 100),
      method: f.get("method"),
      reference: f.get("reference"),
      verified: f.get("verified") === "on",
    });
    revalidatePath(path);
    revalidatePath("/admin/requests");
  } catch (e) {
    if (isRedirect(e)) throw e;
    back(path, failure(e), "bad");
  }
  back(path, "Verified payment recorded. No money was moved by the website.");
}
