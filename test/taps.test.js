import test from "node:test";
import assert from "node:assert/strict";
import { tapsAfterNewPhoto } from "../src/taps.js";

const points = { start: { nx: 0.4, ny: 0.5 }, now: { nx: 0.5, ny: 0.5 }, done: { nx: 0.9, ny: 0.5 } };

test("a new photo 2 clears only where the thing is now", () => {
  assert.deepEqual(tapsAfterNewPhoto(points, 2), { ...points, now: null });
});

test("a new photo 1 starts a new measurement", () => {
  assert.deepEqual(tapsAfterNewPhoto(points, 1), { start: null, now: null, done: null });
  assert.ok(points.start, "the given taps are not changed");
});
