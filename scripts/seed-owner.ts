/**
 * Makes an existing account OWNER in staff_roles (the person must have signed in once).
 *   OWNER_EMAIL=you@example.com npm run seed:owner
 * OWNER access is still only honoured for emails listed in OWNER_EMAILS on Vercel.
 */
import { database } from "../lib/db";

const email = (process.env.OWNER_EMAIL || process.argv[2] || "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Usage: OWNER_EMAIL=you@example.com npm run seed:owner");
  process.exit(1);
}
const sql = database();
const user = (await sql`SELECT id,email FROM neon_auth."user" WHERE lower(email)=${email} AND "emailVerified"=true`)[0];
if (!user) {
  console.error(`No verified account for ${email}. Sign in once at /auth/sign-in, then run this again.`);
  process.exit(1);
}
await sql`INSERT INTO staff_roles(user_id,email,role,updated_by) VALUES(${user.id},${user.email},'owner','seed-owner') ON CONFLICT(user_id) DO UPDATE SET role='owner',email=EXCLUDED.email,updated_at=now(),updated_by='seed-owner'`;
await sql`INSERT INTO admin_audit(actor,actor_email,actor_role,action,resource,details) VALUES('seed-owner',${email},'system','user.role.set',${String(user.id)},${JSON.stringify({ to: "owner" })}::jsonb)`;
const allow = (process.env.OWNER_EMAILS || "").toLowerCase().split(",").map((e) => e.trim());
console.log(`${email} is now OWNER in the database.${allow.includes(email) ? "" : " Also add it to OWNER_EMAILS on Vercel, otherwise the role is not honoured."}`);
