"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/session";
import { canAssignRole, roleFromDatabase, type Role } from "@/lib/auth/roles";
import { auditContext, auditQuery } from "@/lib/audit";
import { ownerEmails } from "@/lib/auth/owner";
import { database } from "@/lib/db";
import { back, failure, isRedirect, parseForm } from "@/lib/admin/form";

const schema = z.object({
  userId: z.string().trim().min(1).max(120),
  role: z.enum(["none", "admin", "guide", "partner"]),
});

export async function setRole(formData: FormData) {
  try {
    const actor = await authorize("users.manage");
    const input = parseForm(schema, formData);
    if (input.userId === actor.id) back("/admin/users", "You cannot change your own role.", "bad");
    const sql = database();
    const user = (
      await sql`SELECT u.id,u.email,s.role FROM neon_auth."user" u LEFT JOIN staff_roles s ON s.user_id=u.id WHERE u.id=${input.userId} AND u."emailVerified"=true`
    )[0];
    if (!user) back("/admin/users", "User not found or email not verified.", "bad");
    // An "owner" row whose email is no longer in OWNER_EMAILS is stale and grants nothing.
    const stored: Role = roleFromDatabase(user.role as string | null);
    const allowlisted = ownerEmails().includes(String(user.email).toLowerCase());
    const current: Role = stored === "owner" && !allowlisted ? "tourist" : stored;
    if (!canAssignRole(actor.role, input.role, current))
      back("/admin/users", "This role change is not allowed.", "bad");
    const change =
      input.role === "none"
        ? sql`DELETE FROM staff_roles WHERE user_id=${input.userId}`
        : sql`INSERT INTO staff_roles(user_id,email,role,updated_by) VALUES(${input.userId},${user.email},${input.role},${actor.id}) ON CONFLICT(user_id) DO UPDATE SET role=EXCLUDED.role,email=EXCLUDED.email,updated_at=now(),updated_by=EXCLUDED.updated_by`;
    // The change and its audit entry commit together or not at all.
    const ctx = await auditContext();
    await sql.transaction([
      change,
      auditQuery(actor, ctx, "user.role.set", input.userId, {
        email: user.email,
        from: stored === "owner" && !allowlisted ? "owner (stale)" : current,
        to: input.role === "none" ? "tourist" : input.role,
      }),
    ]);
    revalidatePath("/admin/users");
    back("/admin/users", `Role updated for ${user.email}.`);
  } catch (error) {
    if (isRedirect(error)) throw error;
    back("/admin/users", failure(error), "bad");
  }
}
