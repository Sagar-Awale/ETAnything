import { estimateFinish } from "./estimator.js";
import { readPhotoTime } from "./exif.js";
import { tapsAfterNewPhoto } from "./taps.js";

const TAP_ORDER = ["start", "now", "done"];

const TAP_ERROR_CSS_PX = 5;

const state = {
  photos: {
    1: { url: null, width: 0, height: 0, time: null },
    2: { url: null, width: 0, height: 0, time: null },
  },
  activeStep: "start", // "start" | "now" | "done"
  points: {
    start: null, // { nx, ny } where nx in [0, 1], ny in [0, 1]
    now: null,
    done: null,
  },
};

const els = {
  loadSamplesBtn: document.getElementById("load-samples-btn"),
  photo1Input: document.getElementById("photo1-input"),
  photo2Input: document.getElementById("photo2-input"),
  photo1Label: document.getElementById("photo1-label"),
  photo2Label: document.getElementById("photo2-label"),
  photo1Thumb: document.getElementById("photo1-thumb"),
  photo2Thumb: document.getElementById("photo2-thumb"),
  photoError: document.getElementById("photo-error"),
  time1Input: document.getElementById("time1-input"),
  time2Input: document.getElementById("time2-input"),
  time1Source: document.getElementById("time1-source"),
  time2Source: document.getElementById("time2-source"),
  tapSection: document.getElementById("tap-section"),
  resetTapsBtn: document.getElementById("reset-taps-btn"),
  tapPills: Array.from(document.querySelectorAll(".tap-pill")),
  tapPrompt: document.getElementById("tap-prompt"),
  stageWrap: document.getElementById("stage-wrap"),
  stageImage: document.getElementById("stage-image"),
  stageOverlay: document.getElementById("stage-overlay"),
  stageCaption: document.getElementById("stage-caption"),
  resultSection: document.getElementById("result-section"),
  resultBody: document.getElementById("result-body"),
};

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toLocalDateTimeInput(date) {
  if (!date || !Number.isFinite(date.getTime())) return "";
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  );
}

function parseLocalDateTimeInput(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) {
    return `${totalSec} sec`;
  }
  const totalMin = Math.round(totalSec / 60);
  if (totalMin < 60) {
    return `${totalMin} min`;
  }
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 24) {
    return mins === 0 ? `${hours} hr` : `${hours} hr ${mins} min`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours === 0 ? `${days} d` : `${days} d ${remHours} hr`;
}

function formatClockTime(date, referenceDate) {
  const sameDay =
    date.getFullYear() === referenceDate.getFullYear() &&
    date.getMonth() === referenceDate.getMonth() &&
    date.getDate() === referenceDate.getDate();

  const timeStr = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  if (sameDay) return timeStr;

  const dayStr = date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `${dayStr}, ${timeStr}`;
}

function getImageDimensions(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = reject;
    img.src = url;
  });
}

async function handlePhotoFile(slot, file) {
  if (!file) return;

  const url = URL.createObjectURL(file);
  let dims;
  try {
    dims = await getImageDimensions(url);
  } catch {
    // For example a HEIC photo in a browser that can't show it. Keep the old photo.
    URL.revokeObjectURL(url);
    els.photoError.textContent = `This browser can't open ${file.name}. Choose a JPEG or PNG photo for Photo ${slot}.`;
    els.photoError.classList.remove("hidden");
    return;
  }
  const timeInfo = await readPhotoTime(file);
  els.photoError.classList.add("hidden");

  if (state.photos[slot].url) {
    URL.revokeObjectURL(state.photos[slot].url);
  }
  state.points = tapsAfterNewPhoto(state.points, slot);
  state.activeStep = TAP_ORDER.find((step) => !state.points[step]);

  state.photos[slot] = {
    url,
    width: dims.width,
    height: dims.height,
    time: timeInfo.date,
  };

  const thumb = slot === 1 ? els.photo1Thumb : els.photo2Thumb;
  const label = slot === 1 ? els.photo1Label : els.photo2Label;
  const timeInput = slot === 1 ? els.time1Input : els.time2Input;
  const sourceBadge = slot === 1 ? els.time1Source : els.time2Source;

  thumb.src = url;
  thumb.classList.remove("hidden");
  label.textContent = "Change photo";
  label.classList.add("loaded");

  if (timeInfo.date) {
    timeInput.value = toLocalDateTimeInput(timeInfo.date);
    sourceBadge.textContent = timeInfo.source === "exif" ? "From EXIF" : "From file time";
  } else {
    sourceBadge.textContent = "Enter time";
  }

  if (state.photos[1].url && state.photos[2].url) {
    els.tapSection.classList.remove("hidden");
    renderStage();
    renderEstimate();
  }
}

async function loadSamplePhotos() {
  els.loadSamplesBtn.disabled = true;
  els.loadSamplesBtn.textContent = "Loading sample...";
  try {
    const [res1, res2] = await Promise.all([
      fetch("samples/progress-40.jpg"),
      fetch("samples/progress-50.jpg"),
    ]);
    const [blob1, blob2] = await Promise.all([res1.blob(), res2.blob()]);
    const file1 = new File([blob1], "progress-40.jpg", { type: "image/jpeg" });
    const file2 = new File([blob2], "progress-50.jpg", { type: "image/jpeg" });

    await handlePhotoFile(1, file1);
    await handlePhotoFile(2, file2);
  } finally {
    els.loadSamplesBtn.disabled = false;
    els.loadSamplesBtn.textContent = "Load 40% & 50% sample";
  }
}

function getActivePhotoSlot() {
  return state.activeStep === "start" ? 1 : 2;
}

function renderStage() {
  const slot = getActivePhotoSlot();
  const photo = state.photos[slot];
  if (!photo.url) return;

  if (els.stageImage.src !== photo.url) {
    els.stageImage.src = photo.url;
  }

  const prompts = {
    start: 'Tap where the thing <strong>was</strong> in Photo 1.',
    now: 'Tap where it <strong>is now</strong> in Photo 2.',
    done: 'Tap where <strong>&ldquo;done&rdquo;</strong> is.',
  };
  els.tapPrompt.innerHTML = prompts[state.activeStep];
  els.stageCaption.textContent =
    slot === 1 ? "Showing Photo 1 (earlier)" : "Showing Photo 2 (now)";

  for (const pill of els.tapPills) {
    const step = pill.dataset.step;
    pill.setAttribute("aria-selected", String(step === state.activeStep));
    pill.classList.toggle("placed", Boolean(state.points[step]));
  }

  renderOverlay();
}

function renderOverlay() {
  const svg = els.stageOverlay;
  const { start, now, done } = state.points;
  const parts = [];

  if (start && done) {
    parts.push(
      `<line x1="${start.nx * 100}%" y1="${start.ny * 100}%" x2="${done.nx * 100}%" y2="${done.ny * 100}%" stroke="rgba(255,255,255,0.85)" stroke-width="2" stroke-dasharray="6 4" />`
    );
  }

  const pins = [
    { key: "start", label: "1", color: "#d97706" },
    { key: "now", label: "2", color: "#2563eb" },
    { key: "done", label: "3", color: "#059669" },
  ];

  for (const pin of pins) {
    const pt = state.points[pin.key];
    if (!pt) continue;
    const x = `${pt.nx * 100}%`;
    const y = `${pt.ny * 100}%`;
    const isActive = state.activeStep === pin.key;
    const r = isActive ? 13 : 11;
    parts.push(
      `<g>
        <circle cx="${x}" cy="${y}" r="${r}" fill="${pin.color}" stroke="#ffffff" stroke-width="2.5" />
        <text x="${x}" y="${y}" fill="#ffffff" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="central">${pin.label}</text>
      </g>`
    );
  }

  svg.innerHTML = parts.join("");
}

function handleStageTap(event) {
  const rect = els.stageImage.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));

  state.points[state.activeStep] = { nx, ny };

  // Advance automatically to the next unplaced point.
  const nextUnplaced = TAP_ORDER.find((step) => !state.points[step]);
  if (nextUnplaced) {
    state.activeStep = nextUnplaced;
  }

  renderStage();
  renderEstimate();
}

function toAspectCoords(pt, aspectRatio) {
  return { x: pt.nx, y: pt.ny * aspectRatio };
}

function renderEstimate() {
  const { start, now, done } = state.points;
  if (!start || !now || !done) {
    els.resultSection.classList.add("hidden");
    return;
  }

  els.resultSection.classList.remove("hidden");

  const time1 = parseLocalDateTimeInput(els.time1Input.value);
  const time2 = parseLocalDateTimeInput(els.time2Input.value);

  const photo = state.photos[2].width > 0 ? state.photos[2] : state.photos[1];
  const aspectRatio = photo.width > 0 ? photo.height / photo.width : 1;

  const renderedWidth = els.stageImage.getBoundingClientRect().width || 360;
  const tapPrecision = TAP_ERROR_CSS_PX / renderedWidth;

  const result = estimateFinish({
    start: toAspectCoords(start, aspectRatio),
    now: toAspectCoords(now, aspectRatio),
    done: toAspectCoords(done, aspectRatio),
    time1,
    time2,
    tapPrecision,
  });

  if (result.status === "ok") {
    const pct = Math.round(result.progressFraction * 100);
    els.resultBody.innerHTML = `
      <p class="result-headline">Likely done around ${formatClockTime(result.likely, time2)}</p>
      <p class="result-sub">About ${formatDuration(result.remainingMs.likely)} left (${formatDuration(result.remainingMs.earliest)} &ndash; ${formatDuration(result.remainingMs.latest)})</p>
      <div class="range-grid">
        <div class="range-cell">
          <div class="range-label">Earliest</div>
          <div class="range-time">${formatClockTime(result.earliest, time2)}</div>
          <div class="range-duration">${formatDuration(result.remainingMs.earliest)}</div>
        </div>
        <div class="range-cell likely">
          <div class="range-label">Likely</div>
          <div class="range-time">${formatClockTime(result.likely, time2)}</div>
          <div class="range-duration">${formatDuration(result.remainingMs.likely)}</div>
        </div>
        <div class="range-cell">
          <div class="range-label">Latest</div>
          <div class="range-time">${formatClockTime(result.latest, time2)}</div>
          <div class="range-duration">${formatDuration(result.remainingMs.latest)}</div>
        </div>
      </div>
      <p class="result-detail">
        Moved ${pct}% of the way from &ldquo;was&rdquo; to &ldquo;done&rdquo; in ${formatDuration(result.elapsedMs)}.
      </p>
    `;
    return;
  }

  const notices = {
    no_movement: {
      title: "Nothing has moved",
      body: "The change between your two taps is too small to tell apart from tap precision. Wait a bit longer and take another photo.",
    },
    moving_away: {
      title: 'Moving away from "done"',
      body: 'Tap 2 is further from "done" than Tap 1. Check your taps or photo order.',
    },
    already_done: {
      title: "Already finished",
      body: 'Tap 2 has already reached or passed "done".',
    },
    invalid: {
      title: "Check your inputs",
      body: result.message,
    },
  };

  const notice = notices[result.status] || notices.invalid;
  els.resultBody.innerHTML = `
    <div class="result-notice">
      <strong>${notice.title}</strong>
      <p>${notice.body}</p>
    </div>
  `;
}

els.photo1Input.addEventListener("change", (e) => handlePhotoFile(1, e.target.files?.[0]));
els.photo2Input.addEventListener("change", (e) => handlePhotoFile(2, e.target.files?.[0]));

els.time1Input.addEventListener("input", () => {
  els.time1Source.textContent = "Edited";
  renderEstimate();
});
els.time2Input.addEventListener("input", () => {
  els.time2Source.textContent = "Edited";
  renderEstimate();
});

els.tapPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    state.activeStep = pill.dataset.step;
    renderStage();
  });
});

els.stageWrap.addEventListener("click", handleStageTap);

els.resetTapsBtn.addEventListener("click", () => {
  state.points = { start: null, now: null, done: null };
  state.activeStep = "start";
  renderStage();
  renderEstimate();
});

els.loadSamplesBtn.addEventListener("click", loadSamplePhotos);
