import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inviteGuide } from "../lib/platform/guides";
import { hash } from "../lib/hub/security";
import { database } from "../lib/db";
import { manualPlace } from "../lib/places/manual";
import { insertPlace, updatePlace } from "../lib/places/store";
import { runAssistant } from "../lib/assistant/run";
import { assistantSettingsSchema } from "../lib/assistant/settings";
import { freshKnowledge } from "../lib/assistant/knowledge";
import { createPlan } from "../lib/hub/store";
import { planSchema } from "../lib/hub/types";
import {
  bookingMessages,
  conversationAccess,
  sendBookingMessage,
} from "../lib/tours/conversation";
import { recordOfflineReceipt } from "../lib/admin/offline-payments";
import { ownerInbox } from "../lib/admin/inbox";
import { handle as hubApi } from "../lib/hub/api";
import type { CurrentUser } from "../lib/auth/session";
if (process.env.INTEGRATION_BRANCH !== "platform-v2-test-2026-11-19")
  throw new Error("Use the isolated test branch only.");
if (
  process.env.STRIPE_SECRET_KEY ||
  process.env.RESEND_API_KEY ||
  process.env.TELEGRAM_BOT_TOKEN
)
  throw new Error("Live messaging/payment credentials must be absent.");
const sql = database(),
  prefix = `ow-${randomUUID()}`,
  requestId = randomUUID(),
  receipt = randomUUID(),
  qId = `${prefix}-quote`,
  tourId = `tb_${randomUUID().replace(/-/g, "").slice(0, 20)}`,
  guideId = `${prefix}-guide`;
const client: CurrentUser = {
    id: prefix + "-client",
    email: "client@example.test",
    name: "Test client",
    role: "tourist",
  },
  owner: CurrentUser = {
    id: prefix + "-owner",
    email: "owner@example.test",
    name: "Test owner",
    role: "owner",
  },
  outsider: CurrentUser = { ...client, id: prefix + "-outsider" };
const plan = planSchema.parse({
  title: prefix,
  startDate: "2027-01-10",
  adults: 2,
  days: [
    {
      stops: [
        { id: "stop-1", itemId: "panfilov", start: "10:00", duration: 60 },
      ],
    },
  ],
});
const p = await createPlan(plan);
const item = manualPlace(
  {
    name: prefix,
    category: "viewpoint",
    lat: 43.25,
    lng: 76.95,
    region: "Almaty",
    city: "Almaty",
    description: "Owner verified description A",
  },
  prefix,
  prefix,
);
let count = 0;
const pass = (s: string) => console.log(`PASS ${++count}: ${s}`);
async function bot(message: string) {
  let done = "";
  for await (const e of runAssistant({
    userText: message,
    history: [],
    lang: "en",
    settings: assistantSettingsSchema.parse({ mode: "bot" }),
  }))
    if (e.type === "done") {
      assert.equal(e.usage.input, 0);
      assert.equal(e.usage.output, 0);
      assert(e.tools.includes("current-site-bot"));
      done = e.text;
    }
  return done;
}
try {
  await insertPlace(item);
  assert.equal(
    (await sql`SELECT status FROM hub_catalog WHERE id=${prefix}`)[0].status,
    "pending",
  );
  pass("manual place is a review draft");
  await updatePlace({ ...item, status: "approved" });
  assert((await bot(prefix)).includes("description A"));
  await updatePlace({
    ...item,
    status: "approved",
    description: "Owner corrected description B",
  });
  const refreshed = await bot(prefix);
  assert(refreshed.includes("description B"));
  assert(!refreshed.includes("description A"));
  pass(
    "no-key bot sees an owner edit on the next question with zero model tokens",
  );
  await updatePlace({ ...item, status: "hidden" });
  assert(!(await bot(prefix)).includes("description A"));
  pass("unpublished places are not used by the public bot");
  await sql`INSERT INTO guides(id,data,status) VALUES(${guideId},${JSON.stringify({ id: guideId, name: prefix + " Published Guide", email: "private-guide@example.test", bio: "Public biography", languages: ["en"], specialties: [], rateMinor: 500000, rateType: "hour", currency: "KZT", status: "active" })}::jsonb,'active')`;
  const facts = await freshKnowledge("guides");
  const g = facts.guides?.find((x) => x.id === guideId);
  assert(g);
  assert.equal(g.rateType, "hour");
  assert(!JSON.stringify(facts).includes("private-guide@example.test"));
  pass(
    "guide knowledge has current published rates without private contact data",
  );
  const invite = await inviteGuide(guideId, owner.id);
  assert.equal(invite.delivery, "manual-link");
  const invitationKey = new URLSearchParams(
    new URL(invite.url).hash.slice(1),
  ).get("invite");
  assert(invitationKey);
  const invited = (
    await sql`SELECT email FROM guide_invites WHERE token_hash=${hash(invitationKey)}`
  )[0];
  assert.equal(invited.email, "private-guide@example.test");
  pass(
    "guide invitation works without an email API and stays bound to the invited email",
  );
  await sql`INSERT INTO tour_bookings(id,user_id,email,place_ids,adults,start_date,end_date,days,estimate,estimate_min_minor,estimate_max_minor,amount_due_minor) VALUES(${tourId},${client.id},${client.email},'["panfilov"]',2,'2027-01-10','2027-01-10',1,'{}',0,10000,3000)`;
  await assert.rejects(conversationAccess(tourId, null), /Sign in/);
  await assert.rejects(conversationAccess(tourId, outsider), /not found/);
  pass("booking conversation rejects anonymous and unrelated clients");
  const message = { body: "Can we discuss my route?", clientId: randomUUID() };
  await Promise.all([
    sendBookingMessage(tourId, client, message),
    sendBookingMessage(tourId, client, message),
  ]);
  assert.equal((await bookingMessages(tourId)).length, 1);
  await sendBookingMessage(tourId, owner, {
    body: "Yes, let us agree the route before payment.",
    clientId: randomUUID(),
  });
  const messages = await bookingMessages(tourId);
  assert.equal(messages.length, 2);
  assert.equal(messages[1].author, "team");
  pass(
    "client/team conversation persists and concurrent retries do not duplicate messages",
  );
  await sql`INSERT INTO hub_requests(id,plan_id,guest,idempotency_key,status) VALUES(${requestId},${p.id},${JSON.stringify({ name: prefix, email: client.email, language: "en" })}::jsonb,${prefix},'confirmed')`;
  await sql`INSERT INTO hub_quotes(id,request_id,plan_version,plan,breakdown,amount_minor,currency,deposit_percent,terms,status) VALUES(${qId},${requestId},1,${JSON.stringify(plan)}::jsonb,'{}',10000,'KZT',30,'Test terms','approved')`;
  await sql`UPDATE hub_requests SET quote_id=${qId} WHERE id=${requestId}`;
  const payment = {
    id: receipt,
    requestId,
    amountMinor: 4000,
    method: "bank-transfer",
    reference: "Test bank reference",
    verified: true,
  };
  await assert.rejects(recordOfflineReceipt(client, payment), /Only the owner/);
  await assert.rejects(
    recordOfflineReceipt(owner, { ...payment, verified: false }),
  );
  pass("only the owner can record an explicitly verified offline payment");
  await Promise.all([
    recordOfflineReceipt(owner, payment),
    recordOfflineReceipt(owner, payment),
  ]);
  assert.equal(
    Number(
      (await sql`SELECT paid_minor FROM hub_requests WHERE id=${requestId}`)[0]
        .paid_minor,
    ),
    4000,
  );
  assert.equal(
    (
      await sql`SELECT method FROM offline_payment_details WHERE receipt_id=${receipt}`
    )[0].method,
    "bank-transfer",
  );
  pass(
    "concurrent receipt retries record one payment and preserve the bank-transfer reference",
  );
  await assert.rejects(
    recordOfflineReceipt(owner, {
      ...payment,
      id: randomUUID(),
      amountMinor: 7000,
    }),
  );
  assert.equal(
    Number(
      (await sql`SELECT paid_minor FROM hub_requests WHERE id=${requestId}`)[0]
        .paid_minor,
    ),
    4000,
  );
  pass("overpayment is rejected atomically without moving money");
  const visible = await ownerInbox(owner, prefix);
  assert(visible.some((r) => r.id === requestId));
  const restricted = await ownerInbox(
    { ...owner, id: outsider.id, role: "admin" },
    prefix,
  );
  assert(!restricted.some((r) => r.id === requestId));
  pass("client inbox preserves assigned-manager access for itinerary requests");
  const noKey = await hubApi(
    new Request(`https://example.test/api/hub/requests/${requestId}`),
    ["requests", requestId],
  ).catch((e) => e);
  assert.equal(noKey.status, 403);
  const detail = await (
    await hubApi(
      new Request(`https://example.test/api/hub/requests/${requestId}`, {
        headers: { "x-plan-key": p.editToken },
      }),
      ["requests", requestId],
    )
  ).json();
  assert.equal(detail.request.id, requestId);
  pass(
    "request messages and payment instructions remain behind the private plan capability",
  );
  console.log(
    `Owner workflow: ${count} checks passed. No real message, charge or transfer was sent.`,
  );
} finally {
  await sql`DELETE FROM tour_bookings WHERE id=${tourId}`;
  await sql`DELETE FROM hub_notifications WHERE id IN (SELECT 'guide-invite:'||token_hash FROM guide_invites WHERE guide_id=${guideId})`;
  await sql`DELETE FROM guide_invites WHERE guide_id=${guideId}`;
  await sql`DELETE FROM guides WHERE id=${guideId}`;
  await sql`DELETE FROM offline_payment_details WHERE receipt_id IN (SELECT id FROM platform_cash WHERE request_id=${requestId})`;
  await sql`DELETE FROM platform_documents WHERE request_id=${requestId}`;
  await sql`DELETE FROM platform_cash WHERE request_id=${requestId}`;
  await sql`UPDATE hub_requests SET quote_id=NULL WHERE id=${requestId}`;
  await sql`DELETE FROM hub_quotes WHERE request_id=${requestId}`;
  await sql`DELETE FROM hub_requests WHERE id=${requestId}`;
  await sql`DELETE FROM hub_plans WHERE id=${p.id}`;
  await sql`DELETE FROM hub_catalog WHERE id=${prefix}`;
  await sql`DELETE FROM admin_audit WHERE actor=${owner.id} OR resource=${prefix}`;
  console.log("Isolated owner-workflow fixtures removed.");
}
