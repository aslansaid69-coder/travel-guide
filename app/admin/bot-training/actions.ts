"use server";
import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/session";
import { recordAudit } from "@/lib/audit";
import { back, failure, formObject, isRedirect } from "@/lib/admin/form";
import { deleteKnowledge, dismissUnanswered, saveKnowledge } from "@/lib/assistant/teach-store";

const PAGE = "/admin/bot-training";

export async function saveAnswer(formData: FormData) {
  try {
    const actor = await authorize("assistant.train");
    const raw = formObject(formData);
    const saved = await saveKnowledge({ ...raw, active: raw.active === "on" }, actor.id);
    await recordAudit(actor, "assistant.knowledge.save", saved, {
      question: String(raw.question || "").slice(0, 120),
      placeId: raw.placeId || null,
      fromQuestion: raw.unansweredId || null,
    });
    revalidatePath(PAGE);
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(PAGE, failure(error), "bad");
  }
  back(PAGE, "Saved. The bot uses this answer from the next question.");
}

export async function removeAnswer(formData: FormData) {
  try {
    const actor = await authorize("assistant.train");
    const id = String(formData.get("id") || "");
    await deleteKnowledge(id);
    await recordAudit(actor, "assistant.knowledge.delete", id);
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(PAGE, failure(error), "bad");
  }
  back(PAGE, "Answer deleted.");
}

export async function dismissQuestion(formData: FormData) {
  try {
    const actor = await authorize("assistant.train");
    const id = String(formData.get("id") || "");
    await dismissUnanswered(id);
    await recordAudit(actor, "assistant.unanswered.dismiss", id);
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(PAGE, failure(error), "bad");
  }
  back(PAGE, "Question dismissed.");
}
