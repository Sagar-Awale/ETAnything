# Design Decisions

This file records the choices made while building the first working framework for ETAnything.

## 1. Zero-dependency vanilla ES modules (Node + Browser)
- **Choice:** Plain JavaScript ES modules (`"type": "module"`) with no bundler, framework, or third-party runtime dependencies, tested with Node's built-in `node:test` runner and served with a minimal Node static file server (`server.js`).
- **Why:** Keeps the codebase small, readable, and easy to run anywhere with Node. The exact same `src/estimator.js` and `src/exif.js` files run in both Node tests and the browser.

## 2. Geometry and uncertainty model
- **Choice:** Project the movement vector (`now - start`) onto the unit vector along the line from `start` to `done`. Model each tap as having uncertainty `tapPrecision` along that axis, giving combined two-tap uncertainty $\Delta = \sqrt{2} \cdot \text{tapPrecision}$ on both the measured movement $d$ and the remaining distance $r = L - d$.
  - **Already finished:** $d \ge L$ (reached or passed "done").
  - **Moving away:** $d < -\Delta$.
  - **Nothing has moved:** $-\Delta \le d \le \Delta$ (movement is zero or indistinguishable from tap noise).
  - **Range when moving:**
    - Earliest remaining time: $\frac{\max(0, r - \Delta)}{d + \Delta} \cdot \Delta t$
    - Likely remaining time: $\frac{r}{d} \cdot \Delta t$
    - Latest remaining time: $\frac{r + \Delta}{d - \Delta} \cdot \Delta t$
- **Why:** Directly implements measuring progress along the `start -> done` line and naturally widens the range whenever movement is small compared to tap precision, without arbitrary magic constants. If a caller omits `tapPrecision`, it defaults to `1.5%` of the `start -> done` distance; the web UI passes a pixel-derived value (`5` CSS pixels mapped into the image's normalized coordinate space).

## 3. Normalized aspect-preserving coordinates in the UI
- **Choice:** Store taps in aspect-preserving normalized image coordinates (`x` in `[0, 1]`, `y` in `[0, height / width]`).
- **Why:** Keeps Euclidean distances undistorted regardless of photo aspect ratio or screen size, and still aligns if the two photos have slightly different pixel dimensions from the same framing.

## 4. Photo file input without forced `capture`
- **Choice:** Use `<input type="file" accept="image/*">` without the `capture` attribute.
- **Why:** On iOS and Android, omitting `capture` lets the user choose either "Take Photo" (camera) or "Photo Library" (existing photos), matching "add or take two photos", while also working cleanly on desktop.

## 5. On-device EXIF timestamp reading with fallback
- **Choice:** Parse JPEG EXIF `DateTimeOriginal` (falling back to `DateTimeDigitized`, `DateTime`, and then `File.lastModified`) purely in-browser via `src/exif.js`, and display the result in an editable `datetime-local` input.
- **Why:** Photos never leave the device, EXIF timestamps are picked up automatically when present (including on the bundled sample JPEGs), and users can always correct a missing or inaccurate clock.

## 6. Sample progress bar images
- **Choice:** Provide two generated JPEG images in `samples/` (`progress-40.jpg` and `progress-50.jpg`) showing a progress bar at 40% and 50%, with embedded EXIF `DateTimeOriginal` timestamps exactly 10 minutes apart.
- **Why:** Allows immediate end-to-end verification of EXIF reading, three-point tapping, and the 40% -> 50% in 10 minutes (~50 minutes left) worked example.

## 7. A new photo needs new taps
- **Choice:** Replacing Photo 1 clears all three taps. Replacing Photo 2 clears only "now". A photo the browser can't open (such as HEIC in Chrome) shows a message and leaves the previous photo in place.
- **Why:** An old tap combined with a new photo's time looks like a valid estimate but is wrong.

## 8. The server hands out only the page's own files
- **Choice:** `server.js` serves `index.html`, `styles.css`, `src/` and `samples/`, and nothing else in the folder.
- **Why:** With `HOST=0.0.0.0` everyone on the same network can reach it, and the project folder also holds `.git`.
