import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOsrm } from "../lib/routing/parse";

test("parseOsrm converts metres/seconds to km/minutes and [lng,lat] to [lat,lng]", () => {
  const r = parseOsrm(
    {
      code: "Ok",
      routes: [
        {
          legs: [
            { distance: 6362.2, duration: 741 },
            { distance: 1000, duration: 60 },
          ],
          geometry: { coordinates: [[76.95, 43.23], [76.98, 43.21]] },
        },
      ],
    },
    3,
  );
  assert.ok(r);
  assert.equal(r.legs.length, 2);
  assert.equal(Math.round(r.legs[0].km * 10) / 10, 6.4);
  assert.equal(r.legs[0].minutes, 12.35);
  assert.deepEqual(r.geometry[0], [43.23, 76.95]);
});

test("parseOsrm rejects errors and leg-count mismatches (caller falls back to haversine)", () => {
  assert.equal(parseOsrm({ code: "NoRoute", routes: [] }, 2), null);
  assert.equal(parseOsrm({ code: "Ok", routes: [{ legs: [{ distance: 1, duration: 1 }], geometry: { coordinates: [] } }] }, 3), null);
  assert.equal(parseOsrm("garbage", 2), null);
});
