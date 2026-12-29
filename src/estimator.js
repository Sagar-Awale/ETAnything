/**
 * ETAnything estimation library.
 *
 * Pure, dependency-free geometry and timing calculation:
 * given three points (start, now, done) and two timestamps (time1, time2),
 * measures progress along the line from start to done and returns an
 * earliest, likely, and latest finish time, or a plain status when nothing
 * has moved, movement is backwards, or the task is already finished.
 */

export const DEFAULT_TAP_PRECISION_RATIO = 0.015;

function isValidPoint(point) {
  return (
    point !== null &&
    typeof point === "object" &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y)
  );
}

function toTimestampMs(value) {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : NaN;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : NaN;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : NaN;
  }
  return NaN;
}

/**
 * Estimate when something will finish based on two photos and three taps.
 *
 * @param {object} input
 * @param {{ x: number, y: number }} input.start - Where the thing was in photo 1.
 * @param {{ x: number, y: number }} input.now - Where the thing is now in photo 2.
 * @param {{ x: number, y: number }} input.done - Where "done" is.
 * @param {Date | number | string} input.time1 - Timestamp of photo 1.
 * @param {Date | number | string} input.time2 - Timestamp of photo 2.
 * @param {number} [input.tapPrecision] - Per-tap uncertainty in the same units as x/y.
 *   Defaults to DEFAULT_TAP_PRECISION_RATIO * distance(start, done).
 */
export function estimateFinish(input) {
  if (!input || typeof input !== "object") {
    return {
      status: "invalid",
      reason: "invalid_points",
      message: "Missing estimation input.",
    };
  }

  const { start, now, done, time1, time2, tapPrecision } = input;

  if (!isValidPoint(start) || !isValidPoint(now) || !isValidPoint(done)) {
    return {
      status: "invalid",
      reason: "invalid_points",
      message: "All three points (start, now, done) must have finite x and y coordinates.",
    };
  }

  const t1 = toTimestampMs(time1);
  const t2 = toTimestampMs(time2);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) {
    return {
      status: "invalid",
      reason: "invalid_times",
      message: "Both photo times must be valid dates or timestamps.",
    };
  }

  const elapsedMs = t2 - t1;
  if (elapsedMs <= 0) {
    return {
      status: "invalid",
      reason: "non_positive_elapsed",
      message: "Photo 2 must be taken after Photo 1.",
    };
  }

  const dxDone = done.x - start.x;
  const dyDone = done.y - start.y;
  const totalDistance = Math.hypot(dxDone, dyDone);

  if (totalDistance === 0) {
    return {
      status: "invalid",
      reason: "same_start_and_done",
      message: "The starting point and \"done\" cannot be the same spot.",
    };
  }

  const precision =
    tapPrecision === undefined
      ? totalDistance * DEFAULT_TAP_PRECISION_RATIO
      : tapPrecision;

  if (!Number.isFinite(precision) || precision < 0) {
    return {
      status: "invalid",
      reason: "invalid_precision",
      message: "tapPrecision must be a non-negative finite number.",
    };
  }

  // Unit vector along the line from start to done.
  const ux = dxDone / totalDistance;
  const uy = dyDone / totalDistance;

  // Signed progress projected onto the start -> done line.
  const dxNow = now.x - start.x;
  const dyNow = now.y - start.y;
  const movedDistance = dxNow * ux + dyNow * uy;
  const remainingDistance = totalDistance - movedDistance;
  const progressFraction = movedDistance / totalDistance;

  // Two independent taps along the line combine in quadrature: sqrt(2) * precision.
  const tapDelta = Math.SQRT2 * precision;

  if (movedDistance >= totalDistance) {
    return {
      status: "already_done",
      message: "Already finished.",
      elapsedMs,
      movedDistance,
      remainingDistance: 0,
      totalDistance,
      progressFraction,
      tapDelta,
    };
  }

  if (movedDistance < -tapDelta) {
    return {
      status: "moving_away",
      message: "It moved away from \"done\".",
      elapsedMs,
      movedDistance,
      remainingDistance,
      totalDistance,
      progressFraction,
      tapDelta,
    };
  }

  if (movedDistance <= tapDelta) {
    return {
      status: "no_movement",
      message: "Nothing has moved.",
      elapsedMs,
      movedDistance,
      remainingDistance,
      totalDistance,
      progressFraction,
      tapDelta,
    };
  }

  const likelyRemainingMs = (remainingDistance / movedDistance) * elapsedMs;
  const earliestRemainingMs =
    (Math.max(0, remainingDistance - tapDelta) / (movedDistance + tapDelta)) *
    elapsedMs;
  const latestRemainingMs =
    ((remainingDistance + tapDelta) / (movedDistance - tapDelta)) * elapsedMs;

  return {
    status: "ok",
    earliest: new Date(t2 + earliestRemainingMs),
    likely: new Date(t2 + likelyRemainingMs),
    latest: new Date(t2 + latestRemainingMs),
    remainingMs: {
      earliest: earliestRemainingMs,
      likely: likelyRemainingMs,
      latest: latestRemainingMs,
    },
    elapsedMs,
    movedDistance,
    remainingDistance,
    totalDistance,
    progressFraction,
    tapDelta,
  };
}
