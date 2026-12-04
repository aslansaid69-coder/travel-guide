import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOKING_STATUSES, canTransition, STATUS_LABELS, transitionActor } from "../lib/tours/status";

test("expired: only an unpaid booking can expire, only the system sets it, and it can only be refunded", () => {
  assert.ok(BOOKING_STATUSES.includes("expired"));
  assert.ok(canTransition("pending", "expired"));
  for (const from of ["paid", "confirmed", "completed", "cancelled", "refunded"] as const)
    assert.equal(canTransition(from, "expired"), false, `${from} → expired`);
  assert.deepEqual(
    BOOKING_STATUSES.filter((to) => canTransition("expired", to)),
    ["refunded"],
  );
  assert.equal(transitionActor("expired"), "webhook", "staff cannot expire a booking by hand");
  assert.ok(STATUS_LABELS.expired.en && STATUS_LABELS.expired.ru && STATUS_LABELS.expired.kk);
});
