"use server";
import { authorize } from "@/lib/auth/session";
import { recordAudit } from "@/lib/audit";
import { uploadImage } from "@/lib/uploads";
import { failure } from "@/lib/admin/form";

/** Uploads a guide portrait to Vercel Blob; the editor stores the returned URL on save. */
export async function uploadGuidePhoto(formData: FormData): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const actor = await authorize("guides.manage");
    const url = await uploadImage(formData.get("file"), "guides");
    await recordAudit(actor, "guide.photo.upload", url);
    return { ok: true, url };
  } catch (error) {
    return { ok: false, error: failure(error) };
  }
}
