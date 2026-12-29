/**
 * Taps that still count after a photo is replaced.
 *
 * A new photo 1 starts a new measurement, so every tap goes. A new photo 2 from
 * the same spot only moves "now". Keeping the old "now" with the new photo's
 * time would give a wrong estimate.
 *
 * @param {{ start: object | null, now: object | null, done: object | null }} points
 * @param {1 | 2} replacedSlot
 */
export function tapsAfterNewPhoto(points, replacedSlot) {
  if (replacedSlot === 1) return { start: null, now: null, done: null };
  return { ...points, now: null };
}
