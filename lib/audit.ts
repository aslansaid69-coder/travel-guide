import "server-only";
import { database } from "@/lib/db";
import { requestContext } from "@/lib/request-context";
import type { CurrentUser } from "@/lib/auth/session";

type Actor = Pick<CurrentUser, "id" | "email" | "role">;
export type AuditContext = { ip: string; userAgent: string };

export const auditContext = () => requestContext().catch((): AuditContext => ({ ip: "", userAgent: "" }));

/**
 * Builds (does not run) the INSERT for one audit entry, so it can join the change it
 * describes in `sql.transaction([...])`. Synchronous on purpose: Neon queries are
 * thenables, and returning one from an async function would execute it immediately.
 */
export function auditQuery(
  actor: Actor,
  ctx: AuditContext,
  action: string,
  resource: string,
  details: Record<string, unknown> = {},
) {
  return database()`INSERT INTO admin_audit(actor,actor_email,actor_role,action,resource,details,ip,user_agent) VALUES(${actor.id},${actor.email},${actor.role},${action.slice(0, 120)},${resource.slice(0, 300)},${JSON.stringify(details)}::jsonb,${ctx.ip},${ctx.userAgent})`;
}

/**
 * Append-only admin action log: who (id, email, role), what (action + resource),
 * details (JSON, never secrets), when, and from where (IP / user agent).
 */
export async function recordAudit(actor: Actor, action: string, resource: string, details: Record<string, unknown> = {}) {
  await auditQuery(actor, await auditContext(), action, resource, details);
}
