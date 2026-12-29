import test from "node:test";
import assert from "node:assert/strict";
import { estimateFinish } from "../src/estimator.js";

const MIN = 60 * 1000;

test("worked example: progress bar from 40% to 50% in 10 minutes (~50 minutes left)", () => {
  const time1 = new Date("2026-12-28T10:00:00Z");
  const time2 = new Date("2026-12-28T10:10:00Z");

  // Bar runs horizontally from x = 0 (0%) to x = 100 (100%).
  // Photo 1 is at 40%, Photo 2 is at 50%, Done is at 100%.
  const result = estimateFinish({
    start: { x: 40, y: 50 },
    now: { x: 50, y: 50 },
    done: { x: 100, y: 50 },
    time1,
    time2,
    tapPrecision: 1, // +/- 1% of the bar per tap
  });

  assert.equal(result.status, "ok");
  assert.equal(Math.round(result.remainingMs.likely / MIN), 50);
  assert.equal(result.likely.toISOString(), "2026-12-28T11:00:00.000Z");

  // Earliest < likely < latest, forming a sensible range around 50 minutes left.
  assert.ok(result.earliest.getTime() < result.likely.getTime());
  assert.ok(result.likely.getTime() < result.latest.getTime());
  assert.ok(result.remainingMs.earliest > 35 * MIN && result.remainingMs.earliest < 48 * MIN);
  assert.ok(result.remainingMs.latest > 52 * MIN && result.remainingMs.latest < 70 * MIN);
});

test("no movement: identical taps report 'nothing has moved'", () => {
  const result = estimateFinish({
    start: { x: 40, y: 50 },
    now: { x: 40, y: 50 },
    done: { x: 100, y: 50 },
    time1: 0,
    time2: 10 * MIN,
    tapPrecision: 1,
  });

  assert.equal(result.status, "no_movement");
  assert.match(result.message, /nothing has moved/i);
});

test("no movement: movement smaller than tap uncertainty reports 'nothing has moved'", () => {
  // With tapPrecision = 2, combined two-tap uncertainty is 2 * sqrt(2) ~= 2.83.
  // A 2-unit shift is indistinguishable from tapping error.
  const result = estimateFinish({
    start: { x: 40, y: 50 },
    now: { x: 42, y: 50 },
    done: { x: 100, y: 50 },
    time1: 0,
    time2: 10 * MIN,
    tapPrecision: 2,
  });

  assert.equal(result.status, "no_movement");
});

test("movement away from 'done' reports 'moving_away'", () => {
  const result = estimateFinish({
    start: { x: 40, y: 50 },
    now: { x: 30, y: 50 },
    done: { x: 100, y: 50 },
    time1: 0,
    time2: 10 * MIN,
    tapPrecision: 1,
  });

  assert.equal(result.status, "moving_away");
  assert.ok(result.movedDistance < 0);
});

test("already finished: 'now' at or past 'done' reports 'already_done'", () => {
  const atDone = estimateFinish({
    start: { x: 40, y: 50 },
    now: { x: 100, y: 50 },
    done: { x: 100, y: 50 },
    time1: 0,
    time2: 10 * MIN,
    tapPrecision: 1,
  });
  assert.equal(atDone.status, "already_done");

  const pastDone = estimateFinish({
    start: { x: 40, y: 50 },
    now: { x: 108, y: 50 },
    done: { x: 100, y: 50 },
    time1: 0,
    time2: 10 * MIN,
    tapPrecision: 1,
  });
  assert.equal(pastDone.status, "already_done");
});

test("range widens when movement is small compared with tap precision", () => {
  const common = {
    start: { x: 0, y: 0 },
    done: { x: 100, y: 0 },
    time1: 0,
    time2: 10 * MIN,
    tapPrecision: 2, // tapDelta ~= 2.83
  };

  const smallMove = estimateFinish({ ...common, now: { x: 5, y: 0 } });
  const largeMove = estimateFinish({ ...common, now: { x: 30, y: 0 } });

  assert.equal(smallMove.status, "ok");
  assert.equal(largeMove.status, "ok");

  // Relative width = (latest - earliest) / likely
  const smallRelWidth =
    (smallMove.remainingMs.latest - smallMove.remainingMs.earliest) /
    smallMove.remainingMs.likely;
  const largeRelWidth =
    (largeMove.remainingMs.latest - largeMove.remainingMs.earliest) /
    largeMove.remainingMs.likely;

  assert.ok(
    smallRelWidth > largeRelWidth * 4,
    `Expected small movement relative range (${smallRelWidth.toFixed(2)}) to be much wider than large movement (${largeRelWidth.toFixed(2)})`
  );
});

test("progress is measured along the line from start to done (diagonal and off-axis taps)", () => {
  // Diagonal line from (0, 0) to (60, 80): length = 100, unit vector = (0.6, 0.8).
  // Halfway along the line is (30, 40). Adding perpendicular offset (-8, 6) should
  // not change the projected progress (50 units moved, 50 remaining -> 10 min left).
  const result = estimateFinish({
    start: { x: 0, y: 0 },
    now: { x: 30 - 8, y: 40 + 6 },
    done: { x: 60, y: 80 },
    time1: 0,
    time2: 10 * MIN,
    tapPrecision: 0,
  });

  assert.equal(result.status, "ok");
  assert.ok(Math.abs(result.movedDistance - 50) < 1e-9);
  assert.ok(Math.abs(result.remainingMs.likely - 10 * MIN) < 1e-6);
});

test("rejects invalid inputs cleanly", () => {
  assert.equal(
    estimateFinish({
      start: { x: 10, y: 10 },
      now: { x: 20, y: 10 },
      done: { x: 10, y: 10 },
      time1: 0,
      time2: 10 * MIN,
    }).reason,
    "same_start_and_done"
  );

  assert.equal(
    estimateFinish({
      start: { x: 10, y: 10 },
      now: { x: 20, y: 10 },
      done: { x: 50, y: 10 },
      time1: 10 * MIN,
      time2: 10 * MIN,
    }).reason,
    "non_positive_elapsed"
  );

  assert.equal(
    estimateFinish({
      start: { x: NaN, y: 10 },
      now: { x: 20, y: 10 },
      done: { x: 50, y: 10 },
      time1: 0,
      time2: 10 * MIN,
    }).reason,
    "invalid_points"
  );
});
