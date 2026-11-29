import test from "node:test";
import assert from "node:assert/strict";
import { database } from "../../lib/db";
import { auditQuery } from "../../lib/audit";

const sql = database();
const actor = { id: "it-audit", email: "owner@example.com", role: "owner" as const };
const ctx = { ip: "127.0.0.1", userAgent: "test" };
const count = async (action: string) =>
  Number((await sql`SELECT count(*)::int AS n FROM admin_audit WHERE actor=${actor.id} AND action=${action}`)[0].n);

test.before(async () => {
  await sql`DELETE FROM admin_audit WHERE actor=${actor.id}`;
});

test("building an audit query does not write anything by itself", async () => {
  auditQuery(actor, ctx, "it.unsent", "x");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await count("it.unsent"), 0);
});

test("audit entry commits with the change it describes", async () => {
  await sql.transaction([sql`SELECT 1`, auditQuery(actor, ctx, "it.ok", "x", { a: 1 })]);
  assert.equal(await count("it.ok"), 1);
  const row = (await sql`SELECT actor_email,actor_role,ip,details FROM admin_audit WHERE actor=${actor.id} AND action='it.ok'`)[0];
  assert.deepEqual([row.actor_email, row.actor_role, row.ip, row.details], ["owner@example.com", "owner", "127.0.0.1", { a: 1 }]);
});

test("a failing change rolls back its audit entry (and vice versa)", async () => {
  await assert.rejects(sql.transaction([auditQuery(actor, ctx, "it.rollback", "x"), sql`SELECT 1/0`]));
  assert.equal(await count("it.rollback"), 0);
});

test("owner bootstrap upsert writes only when something changed", async () => {
  await sql`DELETE FROM staff_roles WHERE user_id='it-owner'`;
  const upsert = () =>
    sql`INSERT INTO staff_roles (user_id,email,role) VALUES ('it-owner','o@example.com','owner') ON CONFLICT (user_id) DO UPDATE SET email=EXCLUDED.email,role='owner',updated_at=now() WHERE staff_roles.role<>'owner' OR staff_roles.email<>EXCLUDED.email RETURNING updated_at`;
  assert.equal((await upsert()).length, 1, "first sign-in creates the row");
  assert.equal((await upsert()).length, 0, "later requests do not write");
  await sql`UPDATE staff_roles SET role='admin' WHERE user_id='it-owner'`;
  assert.equal((await upsert()).length, 1, "a demoted row is restored to owner for an allow-listed email");
  await sql`DELETE FROM staff_roles WHERE user_id='it-owner'`;
});
