// Application controller for the 3DGS Digital Museum:
// dashboard catalog/filtering, WebGL2 viewer lifecycle, orbit/touch camera,
// Cache API model fetching, Web Worker sorting, guided tour, and local .splat/.ply loading.

import { parseSplatBuffer, parsePlyBuffer } from "./ply-loader.js";
import { GaussianSplatRenderer } from "./renderer.js";
import { STRINGS, getLocalizedArtifact } from "./i18n.js";

// Views
const dashboardView = document.getElementById("dashboard-view");
const viewerView = document.getElementById("viewer-view");

// Language & Storage
const SKIP_GUIDE_KEY = "3dgs_skip_onboarding";
const LANG_KEY = "3dgs_lang";
let currentLang = localStorage.getItem(LANG_KEY) === "en" ? "en" : "vi";

// Dashboard DOM
const dashAmbientBg = document.getElementById("dash-ambient-bg");
const dashDustCanvas = document.getElementById("dash-dust-canvas");
const heroBadgeEl = document.getElementById("hero-badge");
const dashLangBtn = document.getElementById("dash-lang-btn");
const museumTitleEl = document.getElementById("museum-title");
const museumSubtitleEl = document.getElementById("museum-subtitle");
const dashTotalArtifacts = document.getElementById("dash-total-artifacts");
const dashTotalCategories = document.getElementById("dash-total-categories");
const statLabelArtifacts = document.getElementById("stat-label-artifacts");
const statLabelCategories = document.getElementById("stat-label-categories");
const statLabelInteractive = document.getElementById("stat-label-interactive");
const heroCtaEl = document.getElementById("hero-cta");
const collectionTitleEl = document.getElementById("collection-title");
const collectionSubEl = document.getElementById("collection-sub");
const dashSearch = document.getElementById("dash-search");
const dashCategories = document.getElementById("dash-categories");
const dashGrid = document.getElementById("dash-grid");
const dashErrorBanner = document.getElementById("dash-error-banner");
const dashErrorText = document.getElementById("dash-error-text");
const dashErrorRetry = document.getElementById("dash-error-retry");

const dashInfoCard = document.getElementById("dash-info-card");
const dashInfoClose = document.getElementById("dash-info-close");
const infoCategory = document.getElementById("info-category");
const infoThumb = document.getElementById("info-thumb");
const infoName = document.getElementById("info-name");
const infoDesc = document.getElementById("info-desc");
const lblEra = document.getElementById("lbl-era");
const lblMaterial = document.getElementById("lbl-material");
const lblDims = document.getElementById("lbl-dims");
const lblOrigin = document.getElementById("lbl-origin");
const infoEra = document.getElementById("info-era");
const infoMaterial = document.getElementById("info-material");
const infoDims = document.getElementById("info-dims");
const infoOrigin = document.getElementById("info-origin");
const infoCurator = document.getElementById("info-curator");
const enter3dBtn = document.getElementById("enter-3d-btn");

// Viewer DOM
const canvas = document.getElementById("glcanvas");
const hotspotsLayer = document.getElementById("hotspots-layer");
const statusBar = document.getElementById("status-bar");
const hud = document.getElementById("hud");
const toggleHudBtn = document.getElementById("toggle-hud");
const hudTitleEl = document.getElementById("hud-title");
const hudSubtitle = document.getElementById("hud-subtitle");

const backToDashBtn = document.getElementById("back-to-dash-btn");
const artifactNameEl = document.getElementById("artifact-name");
const artifactDimsEl = document.getElementById("artifact-dims");
const viewerLangBtn = document.getElementById("viewer-lang-btn");

const toggleInfoCardBtn = document.getElementById("toggle-info-card-btn");
const viewerInfoCard = document.getElementById("viewer-info-card");
const vInfoClose = document.getElementById("v-info-close");
const vInfoCategory = document.getElementById("v-info-category");
const vInfoName = document.getElementById("v-info-name");
const vInfoDesc = document.getElementById("v-info-desc");
const vLblEra = document.getElementById("v-lbl-era");
const vLblMaterial = document.getElementById("v-lbl-material");
const vLblDims = document.getElementById("v-lbl-dims");
const vInfoEra = document.getElementById("v-info-era");
const vInfoMaterial = document.getElementById("v-info-material");
const vInfoDims = document.getElementById("v-info-dims");

const curatedViewsTitleEl = document.getElementById("curated-views-title");
const curatedViewsEl = document.getElementById("curated-views");
const displaySettingsTitleEl = document.getElementById("display-settings-title");
const resetCamBtn = document.getElementById("reset-cam");
const envLabelEl = document.getElementById("env-label");
const envSelect = document.getElementById("env-select");
const qualityLabelEl = document.getElementById("quality-label");
const qualitySelect = document.getElementById("quality-select");
const voiceToggle = document.getElementById("voice-toggle");
const voiceLabelEl = document.getElementById("voice-label");
const showGuideBtn = document.getElementById("show-guide-btn");

// Scale Bar
const scaleBarLabel = document.getElementById("scale-bar-label");
const scaleBarLine = document.getElementById("scale-bar-line");

// Technical mode DOM
const techToggleBtn = document.getElementById("tech-toggle-btn");
const techModeTitleEl = document.getElementById("tech-mode-title");
const techArrow = document.getElementById("tech-arrow");
const techPanel = document.getElementById("tech-panel");
const statSplats = document.getElementById("stat-splats");
const statFps = document.getElementById("stat-fps");
const statSort = document.getElementById("stat-sort");
const statPsnr = document.getElementById("stat-psnr");
const statSsim = document.getElementById("stat-ssim");
const statLpips = document.getElementById("stat-lpips");
const camSelect = document.getElementById("cam-select");
const prevCamBtn = document.getElementById("prev-cam");
const nextCamBtn = document.getElementById("next-cam");
const scaleSlider = document.getElementById("scale-slider");
const scaleVal = document.getElementById("scale-val");
const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");

// Topbar actions & Modals
const guidedTourBtn = document.getElementById("guided-tour-btn");
const autoOrbitBtn = document.getElementById("auto-orbit-btn");
const pedestalToggleBtn = document.getElementById("pedestal-toggle-btn");
const hotspotsToggleBtn = document.getElementById("hotspots-toggle-btn");
const gtCompareBtn = document.getElementById("gt-compare-btn");
const snapshotBtn = document.getElementById("snapshot-btn");
const shareBtn = document.getElementById("share-btn");

const gtModal = document.getElementById("gt-modal");
const gtTitleEl = document.getElementById("gt-title");
const closeGtBtn = document.getElementById("close-gt-btn");
const gtImage = document.getElementById("gt-image");
const gtCaption = document.getElementById("gt-caption");

const hotspotCard = document.getElementById("hotspot-card");
const hotspotTitle = document.getElementById("hotspot-title");
const hotspotDesc = document.getElementById("hotspot-desc");
const hotspotClose = document.getElementById("hotspot-close");

// Onboarding Overlay
const onboardingOverlay = document.getElementById("onboarding-overlay");
const guideHeadingEl = document.getElementById("guide-heading");
const onboardingSubtitle = document.getElementById("onboarding-subtitle");
const guideLeftTitleEl = document.getElementById("guide-left-title");
const guideLeftDescEl = document.getElementById("guide-left-desc");
const guideRightTitleEl = document.getElementById("guide-right-title");
const guideRightDescEl = document.getElementById("guide-right-desc");
const guideWheelTitleEl = document.getElementById("guide-wheel-title");
const guideWheelDescEl = document.getElementById("guide-wheel-desc");
const onboardingDontShow = document.getElementById("onboarding-dont-show");
const dontShowLabelEl = document.getElementById("dont-show-label");
const progressFill = document.getElementById("progress-fill");
const loadingDetail = document.getElementById("loading-detail");
const onboardingCountdown = document.getElementById("onboarding-countdown");
const onboardingSkipBtn = document.getElementById("onboarding-skip-btn");

function t() {
  return STRINGS[currentLang];
}

function setStatus(text, show = true) {
  statusBar.textContent = text;
  statusBar.classList.toggle("hidden", !show);
}

let dashRetryHandler = null;
function showDashboardError(text, onRetry = null) {
  dashErrorText.textContent = text;
  dashRetryHandler = onRetry;
  dashErrorRetry.classList.toggle("hidden", !onRetry);
  dashErrorBanner.classList.remove("hidden");
}

function clearDashboardError() {
  dashErrorBanner.classList.add("hidden");
  dashRetryHandler = null;
}

dashErrorRetry.addEventListener("click", () => {
  if (dashRetryHandler) dashRetryHandler();
});

// ==================== CACHE API + PREFETCH ====================
const memoryBufferCache = new Map();
const pendingFetches = new Map();
const CACHE_NAME = "3dgs-museum-cache-v2";

async function fetchBufferWithCache(url, onProgress) {
  if (memoryBufferCache.has(url)) {
    if (onProgress) onProgress(100, "Loaded from cache");
    return memoryBufferCache.get(url);
  }
  if (pendingFetches.has(url)) {
    const buf = await pendingFetches.get(url);
    if (onProgress) onProgress(100, "Loaded from prefetch");
    return buf;
  }

  const job = (async () => {
    // Try Cache API first
    if ("caches" in window) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const cachedResp = await cache.match(url);
        if (cachedResp) {
          const buf = await cachedResp.arrayBuffer();
          memoryBufferCache.set(url, buf);
          if (onProgress) onProgress(100, "Loaded from browser cache");
          return buf;
        }
      } catch {
        // Cache API unavailable or blocked
      }
    }

    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
    const total = parseInt(res.headers.get("Content-Length") || "0", 10);

    let buffer;
    if (!res.body || !total) {
      if (onProgress) onProgress(60, "Downloading...");
      buffer = await res.arrayBuffer();
    } else {
      const reader = res.body.getReader();
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        const pct = (received / total) * 100;
        if (onProgress) {
          onProgress(
            pct,
            `${(received / (1024 * 1024)).toFixed(2)} / ${(total / (1024 * 1024)).toFixed(2)} MB (${pct.toFixed(0)}%)`
          );
        }
      }
      const merged = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      buffer = merged.buffer;
    }

    memoryBufferCache.set(url, buffer);
    if ("caches" in window) {
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(url, new Response(buffer.slice(0)));
      } catch {
        // Ignore quota errors
      }
    }
    return buffer;
  })();

  pendingFetches.set(url, job);
  try {
    return await job;
  } finally {
    pendingFetches.delete(url);
  }
}

function prefetchArtifact(artifact) {
  if (!artifact?.splatUrl) return;
  if (memoryBufferCache.has(artifact.splatUrl) || pendingFetches.has(artifact.splatUrl)) return;
  fetchBufferWithCache(artifact.splatUrl).catch(() => {});
}

// ==================== 3D MATH & CAMERA ====================
function mulMat3(A, B) {
  const out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
    }
  }
  return out;
}

function orthonormalizeMat3(M) {
  const c0 = [M[0][0], M[1][0], M[2][0]];
  const l0 = Math.hypot(c0[0], c0[1], c0[2]) || 1;
  c0[0] /= l0; c0[1] /= l0; c0[2] /= l0;

  const c2 = [M[0][2], M[1][2], M[2][2]];
  const dot02 = c0[0] * c2[0] + c0[1] * c2[1] + c0[2] * c2[2];
  c2[0] -= dot02 * c0[0];
  c2[1] -= dot02 * c0[1];
  c2[2] -= dot02 * c0[2];
  const l2 = Math.hypot(c2[0], c2[1], c2[2]) || 1;
  c2[0] /= l2; c2[1] /= l2; c2[2] /= l2;

  const c1 = [
    c2[1] * c0[2] - c2[2] * c0[1],
    c2[2] * c0[0] - c2[0] * c0[2],
    c2[0] * c0[1] - c2[1] * c0[0],
  ];
  return [
    [c0[0], c1[0], c2[0]],
    [c0[1], c1[1], c2[1]],
    [c0[2], c1[2], c2[2]],
  ];
}

function rotAxisAngle(axis, angle) {
  const [x, y, z] = axis;
  const len = Math.hypot(x, y, z) || 1;
  const ux = x / len, uy = y / len, uz = z / len;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  return [
    [c + ux * ux * k, ux * uy * k - uz * s, ux * uz * k + uy * s],
    [uy * ux * k + uz * s, c + uy * uy * k, uy * uz * k - ux * s],
    [uz * ux * k - uy * s, uz * uy * k + ux * s, c + uz * uz * k],
  ];
}

const camera = {
  target: [0, 0, 0],
  distance: 4.0,
  minDistance: 0.4,
  maxDistance: 25.0,
  R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  fovScale: 1241.35 / 718.0,
  aspectFxFy: 1249.82 / 1241.35,
};

let camTween = null;

function computeCameraStateFromPreset(cam) {
  const R = cam.rotation.map((row) => [...row]);
  const pos = cam.position;
  const fwd = [R[0][2], R[1][2], R[2][2]];
  const pivot = currentArtifact?.orbitTarget || [0, 0, 0];
  const toPivot = [pivot[0] - pos[0], pivot[1] - pos[1], pivot[2] - pos[2]];
  const proj = toPivot[0] * fwd[0] + toPivot[1] * fwd[1] + toPivot[2] * fwd[2];
  const distance = Math.max(camera.minDistance, Math.min(camera.maxDistance, proj > 0.5 ? proj : 3.5));
  const target = [
    pos[0] + fwd[0] * distance,
    pos[1] + fwd[1] * distance,
    pos[2] + fwd[2] * distance,
  ];
  return {
    R,
    distance,
    target,
    fovScale: cam.fy && cam.height ? cam.fy / cam.height : camera.fovScale,
    aspectFxFy: cam.fx && cam.fy ? cam.fx / cam.fy : camera.aspectFxFy,
  };
}

function applyCameraPreset(cam, smooth = true) {
  const goal = computeCameraStateFromPreset(cam);
  if (!smooth) {
    camera.R = goal.R;
    camera.distance = goal.distance;
    camera.target = goal.target;
    camera.fovScale = goal.fovScale;
    camera.aspectFxFy = goal.aspectFxFy;
    camTween = null;
    needsSort = true;
    overlayDirty = true;
    return;
  }
  camTween = {
    startTime: performance.now(),
    duration: 480,
    fromR: camera.R.map((r) => [...r]),
    fromDist: camera.distance,
    fromTarget: [...camera.target],
    fromFov: camera.fovScale,
    fromAspect: camera.aspectFxFy,
    to: goal,
  };
}

function stepCameraTween(now) {
  if (!camTween) return false;
  const rawT = Math.min(1, (now - camTween.startTime) / camTween.duration);
  const ease = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

  for (let i = 0; i < 3; i++) {
    camera.target[i] = camTween.fromTarget[i] + (camTween.to.target[i] - camTween.fromTarget[i]) * ease;
    for (let j = 0; j < 3; j++) {
      camera.R[i][j] = camTween.fromR[i][j] + (camTween.to.R[i][j] - camTween.fromR[i][j]) * ease;
    }
  }
  camera.R = orthonormalizeMat3(camera.R);
  camera.distance = camTween.fromDist + (camTween.to.distance - camTween.fromDist) * ease;
  camera.fovScale = camTween.fromFov + (camTween.to.fovScale - camTween.fromFov) * ease;
  camera.aspectFxFy = camTween.fromAspect + (camTween.to.aspectFxFy - camTween.fromAspect) * ease;

  if (rawT >= 1) camTween = null;
  needsSort = true;
  overlayDirty = true;
  return true;
}

function getCameraPos() {
  const fx = camera.R[0][2], fy = camera.R[1][2], fz = camera.R[2][2];
  return [
    camera.target[0] - fx * camera.distance,
    camera.target[1] - fy * camera.distance,
    camera.target[2] - fz * camera.distance,
  ];
}

function getViewMatrixColMajor() {
  const C = getCameraPos();
  const R = camera.R;
  const tx = -(R[0][0] * C[0] + R[1][0] * C[1] + R[2][0] * C[2]);
  const ty = -(R[0][1] * C[0] + R[1][1] * C[1] + R[2][1] * C[2]);
  const tz = -(R[0][2] * C[0] + R[1][2] * C[1] + R[2][2] * C[2]);
  return new Float32Array([
    R[0][0], R[0][1], R[0][2], 0,
    R[1][0], R[1][1], R[1][2], 0,
    R[2][0], R[2][1], R[2][2], 0,
    tx,      ty,      tz,      1,
  ]);
}

function clampDistance(d) {
  return Math.max(camera.minDistance, Math.min(camera.maxDistance, d));
}

function orbitBy(dx, dy) {
  // Turntable yaw around world +Y (down in OpenCV) keeps pedestal level
  const yawAxis = [0, 1, 0];
  const pitchAxis = [camera.R[0][0], camera.R[1][0], camera.R[2][0]];
  camera.R = orthonormalizeMat3(mulMat3(rotAxisAngle(yawAxis, -dx * 0.005), mulMat3(rotAxisAngle(pitchAxis, dy * 0.005), camera.R)));
  needsSort = true;
  overlayDirty = true;
}

function panBy(dx, dy) {
  const panScale = camera.distance * 0.0015;
  const right = [camera.R[0][0], camera.R[1][0], camera.R[2][0]];
  const down = [camera.R[0][1], camera.R[1][1], camera.R[2][1]];
  camera.target[0] -= (right[0] * dx + down[0] * dy) * panScale;
  camera.target[1] -= (right[1] * dx + down[1] * dy) * panScale;
  camera.target[2] -= (right[2] * dx + down[2] * dy) * panScale;
  needsSort = true;
  overlayDirty = true;
}

// Mouse & Touch Controls
let isDragging = false;
let dragMode = "orbit";
let lastX = 0;
let lastY = 0;

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("mousedown", (e) => {
  stopGuidedTour();
  camTween = null;
  isDragging = true;
  dragMode = e.button === 2 || e.shiftKey ? "pan" : "orbit";
  lastX = e.clientX;
  lastY = e.clientY;
});

window.addEventListener("mousemove", (e) => {
  if (!isDragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  if (dragMode === "orbit") orbitBy(dx, dy);
  else panBy(dx, dy);
});

window.addEventListener("mouseup", () => { isDragging = false; });

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    stopGuidedTour();
    camTween = null;
    camera.distance = clampDistance(camera.distance * Math.exp(e.deltaY * 0.001));
    needsSort = true;
    overlayDirty = true;
  },
  { passive: false }
);

let touchMode = null;
let lastTouchDist = 0;
let lastTouchMid = null;

canvas.addEventListener(
  "touchstart",
  (e) => {
    e.preventDefault();
    stopGuidedTour();
    camTween = null;
    if (e.touches.length === 1) {
      touchMode = "orbit";
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      touchMode = "pinch";
      lastTouchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      lastTouchMid = {
        x: (e.touches[0].clientX + e.touches[1].clientX) * 0.5,
        y: (e.touches[0].clientY + e.touches[1].clientY) * 0.5,
      };
    }
  },
  { passive: false }
);

canvas.addEventListener(
  "touchmove",
  (e) => {
    e.preventDefault();
    if (touchMode === "orbit" && e.touches.length === 1) {
      const dx = e.touches[0].clientX - lastX;
      const dy = e.touches[0].clientY - lastY;
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
      orbitBy(dx, dy);
    } else if (touchMode === "pinch" && e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      ) || 1;
      const mid = {
        x: (e.touches[0].clientX + e.touches[1].clientX) * 0.5,
        y: (e.touches[0].clientY + e.touches[1].clientY) * 0.5,
      };
      if (lastTouchDist > 0) camera.distance = clampDistance(camera.distance * (lastTouchDist / dist));
      if (lastTouchMid) panBy(mid.x - lastTouchMid.x, mid.y - lastTouchMid.y);
      lastTouchDist = dist;
      lastTouchMid = mid;
      needsSort = true;
      overlayDirty = true;
    }
  },
  { passive: false }
);

canvas.addEventListener("touchend", (e) => {
  if (e.touches.length === 0) {
    touchMode = null;
    lastTouchDist = 0;
    lastTouchMid = null;
  } else if (e.touches.length === 1) {
    touchMode = "orbit";
    lastX = e.touches[0].clientX;
    lastY = e.touches[0].clientY;
    lastTouchDist = 0;
    lastTouchMid = null;
  }
});

canvas.addEventListener("touchcancel", () => {
  touchMode = null;
  lastTouchDist = 0;
  lastTouchMid = null;
});

window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || viewerView.classList.contains("hidden")) return;
  if (e.key === "r" || e.key === "R") selectCameraIndex(0, true);
});

// ==================== RENDERER & WORKER ====================
let renderer = null;
let webglError = null;
let contextLost = false;

if (!window.WebGL2RenderingContext) {
  webglError = t().errWebgl2;
} else {
  try {
    renderer = new GaussianSplatRenderer(canvas, {
      onContextLost: () => {
        contextLost = true;
        setStatus(t().errContextLost, true);
      },
      onContextRestored: () => {
        contextLost = false;
        setStatus(t().errContextRestored, true);
        if (currentArtifact && inViewer) {
          openArtifactInViewer(currentArtifact, parseInt(camSelect.value || "0", 10), false);
        } else {
          setTimeout(() => { if (!guidedTourActive) setStatus("", false); }, 2500);
        }
      },
    });
  } catch (err) {
    console.error(err);
    webglError = err?.message || t().errWebgl2;
  }
}

window.addEventListener("beforeunload", () => {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  renderer?.dispose();
});

let worker = null;
let workerReady = false;
let isSorting = false;
let needsSort = false;
let recycledSortBuffer = null;
let cameras = [];
let autoOrbit = false;
let showHotspots = true;
let qualityMode = "auto";
let inViewer = false;
let activeLoadSeq = 0;
let overlayDirty = true;

let museumMeta = {};
let catalog = [];
let selectedCategory = null;
let selectedDashboardArtifact = null;
let currentArtifact = null;
let hotspotElements = [];
let countdownTimer = null;

// Guided Tour state
let guidedTourTimer = null;
let guidedTourActive = false;
let guidedTourStep = 0;

function speakText(text) {
  if (!voiceToggle.checked || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = t().speechLang;
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
  } catch {
    // Speech synthesis unavailable
  }
}

function stopSpeech() {
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

function stopGuidedTour() {
  if (guidedTourTimer) {
    clearTimeout(guidedTourTimer);
    guidedTourTimer = null;
  }
  guidedTourActive = false;
  guidedTourBtn.classList.remove("active");
  stopSpeech();
}

function runGuidedTourStep() {
  if (!guidedTourActive || !currentArtifact) return;
  const loc = getLocalizedArtifact(currentArtifact, currentLang);
  const hotspots = loc.hotspots || [];
  const views = loc.curatedViews || [];

  const steps = hotspots.length > 0
    ? hotspots.map((h) => ({ title: h.title, desc: h.description, camIdx: h.cameraIndex ?? 0, hotspotId: h.id }))
    : views.map((v) => ({ title: v.label, desc: loc.description || "", camIdx: v.cameraIndex ?? 0, hotspotId: null }));

  if (steps.length === 0) {
    stopGuidedTour();
    return;
  }

  const step = steps[guidedTourStep % steps.length];
  selectCameraIndex(step.camIdx, true);

  if (step.hotspotId) {
    if (window.innerWidth <= 900) {
      viewerInfoCard.classList.add("hidden");
      toggleInfoCardBtn.classList.remove("active");
    }
    hotspotTitle.textContent = step.title;
    hotspotDesc.textContent = step.desc;
    hotspotCard.classList.remove("hidden");
    hotspotElements.forEach((item) => item.el.classList.toggle("active", item.hs.id === step.hotspotId));
  }

  setStatus(t().tourStepTpl((guidedTourStep % steps.length) + 1, steps.length, step.title), true);
  speakText(`${step.title}. ${step.desc}`);

  guidedTourStep++;
  guidedTourTimer = setTimeout(runGuidedTourStep, 5000);
}

function startGuidedTour() {
  if (guidedTourActive) {
    stopGuidedTour();
    setStatus("", false);
    return;
  }
  guidedTourActive = true;
  guidedTourStep = 0;
  autoOrbit = false;
  autoOrbitBtn.classList.remove("active");
  guidedTourBtn.classList.add("active");
  runGuidedTourStep();
}

function createWorker() {
  if (worker) worker.terminate();
  worker = new Worker("splat-worker.js");
  workerReady = false;
  isSorting = false;
  recycledSortBuffer = null;
  worker.onmessage = (e) => {
    const msg = e.data;
    if (msg.type === "ready") {
      workerReady = true;
      needsSort = true;
      setStatus(`${msg.count.toLocaleString()} splats`, true);
      setTimeout(() => { if (!guidedTourActive) setStatus("", false); }, 2000);
    } else if (msg.type === "sorted") {
      isSorting = false;
      if (renderer) {
        const count = msg.sortedCount ?? (msg.indices.byteLength / 4);
        renderer.updateIndices(new Uint32Array(msg.indices), count);
      }
      recycledSortBuffer = msg.indices;
      statSort.textContent = `${msg.sortMs.toFixed(1)} ms`;
    }
  };
}

function loadModelBuffer(buffer, filename) {
  if (!renderer) throw new Error(webglError || t().errWebgl2);
  const isPly = filename.toLowerCase().endsWith(".ply");
  const data = isPly ? parsePlyBuffer(buffer) : parseSplatBuffer(buffer);
  renderer.uploadSplats(data);
  statSplats.textContent = data.count.toLocaleString();

  createWorker();
  const posCopy = new Float32Array(data.positions);
  worker.postMessage({ type: "init", count: data.count, positions: posCopy.buffer }, [posCopy.buffer]);
}

// ==================== ONBOARDING ====================
let onboardingErrorMode = false;

function startOnboardingOverlay(artifactName, withLoader = true) {
  if (countdownTimer) clearInterval(countdownTimer);
  onboardingErrorMode = false;
  onboardingDontShow.checked = localStorage.getItem(SKIP_GUIDE_KEY) === "1";
  onboardingOverlay.classList.remove("hidden");
  onboardingSubtitle.textContent = artifactName;

  if (withLoader) {
    progressFill.style.width = "0%";
    loadingDetail.textContent = t().skipLoading;
    onboardingSkipBtn.disabled = true;
    onboardingSkipBtn.textContent = t().skipLoading;
  } else {
    progressFill.style.width = "100%";
    loadingDetail.textContent = "";
    onboardingSkipBtn.disabled = false;
    onboardingSkipBtn.textContent = t().startNow;
  }

  let secsLeft = 6;
  let modelLoaded = !withLoader;
  onboardingCountdown.textContent = t().countdownTpl(secsLeft);

  countdownTimer = setInterval(() => {
    secsLeft--;
    if (secsLeft <= 0) {
      if (modelLoaded) closeOnboarding();
    } else {
      onboardingCountdown.textContent = t().countdownTpl(secsLeft);
    }
  }, 1000);

  return {
    onProgress(pct, detail) {
      progressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      loadingDetail.textContent = detail;
    },
    onLoaded() {
      modelLoaded = true;
      progressFill.style.width = "100%";
      onboardingSkipBtn.disabled = false;
      onboardingSkipBtn.textContent = t().startNow;
      if (secsLeft <= 0) closeOnboarding();
    },
    onError(msg) {
      onboardingErrorMode = true;
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      loadingDetail.textContent = msg;
      onboardingCountdown.textContent = "";
      onboardingSkipBtn.disabled = false;
      onboardingSkipBtn.textContent = t().backToMuseum;
    },
  };
}

function closeOnboarding() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  onboardingOverlay.classList.add("hidden");
  if (onboardingErrorMode) {
    onboardingErrorMode = false;
    returnToDashboard();
  }
}

onboardingSkipBtn.addEventListener("click", closeOnboarding);
onboardingDontShow.addEventListener("change", () => {
  localStorage.setItem(SKIP_GUIDE_KEY, onboardingDontShow.checked ? "1" : "0");
});

function syncUrlState(artifactId, camIdx) {
  const params = new URLSearchParams(window.location.search);
  if (artifactId) params.set("artifact", artifactId);
  else params.delete("artifact");
  if (camIdx != null && !isNaN(camIdx)) params.set("cam", String(camIdx));
  else params.delete("cam");
  const qs = params.toString();
  window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
}

// ==================== SCALE BAR ====================
function updateScaleBar(fy) {
  if (!currentArtifact || !fy || canvas.height === 0) return;
  const realWidthCm = currentArtifact.realWidthCm || 12;
  const worldWidth = currentArtifact.worldWidth || 2.5;
  const cmPerWorldUnit = realWidthCm / worldWidth;
  const dpr = canvas.width / (window.innerWidth || 1);
  const pxPerWorldUnit = fy / Math.max(0.1, camera.distance) / dpr;
  const pxPerCm = pxPerWorldUnit / cmPerWorldUnit;

  const candidates = [1, 2, 5, 10, 20, 50];
  let chosenCm = candidates[candidates.length - 1];
  for (const c of candidates) {
    chosenCm = c;
    if (c * pxPerCm >= 45) break;
  }
  const barPx = Math.max(36, Math.min(150, Math.round(chosenCm * pxPerCm)));
  scaleBarLine.style.width = `${barPx}px`;
  scaleBarLabel.textContent = `~${chosenCm} cm (${t().scaleEstimate})`;
}

// ==================== I18N ====================
function applyLanguage() {
  const s = t();
  const langBadge = currentLang === "vi" ? "🌐 VI" : "🌐 EN";
  dashLangBtn.textContent = langBadge;
  viewerLangBtn.textContent = langBadge;

  heroBadgeEl.textContent = s.heroBadge;
  const mTitle = currentLang === "en" && museumMeta.en?.title ? museumMeta.en.title : museumMeta.title;
  const mSub = currentLang === "en" && museumMeta.en?.subtitle ? museumMeta.en.subtitle : museumMeta.subtitle;
  if (mTitle) museumTitleEl.textContent = mTitle;
  if (mSub) museumSubtitleEl.textContent = mSub;

  statLabelArtifacts.textContent = s.statArtifacts;
  statLabelCategories.textContent = s.statCategories;
  statLabelInteractive.textContent = s.statInteractive;
  heroCtaEl.textContent = s.heroCta;
  collectionTitleEl.textContent = s.collectionTitle;
  collectionSubEl.textContent = s.collectionSub;
  dashSearch.placeholder = s.searchPlaceholder;

  lblEra.textContent = s.era;
  lblMaterial.textContent = s.material;
  lblDims.textContent = s.dimensions;
  lblOrigin.textContent = s.origin;
  enter3dBtn.textContent = s.enter3d;

  backToDashBtn.textContent = s.backToMuseum;
  toggleInfoCardBtn.textContent = s.btnInfo;
  autoOrbitBtn.textContent = s.btnAutoOrbit;
  guidedTourBtn.textContent = s.btnGuidedTour;
  pedestalToggleBtn.textContent = s.btnPedestal;
  hotspotsToggleBtn.textContent = s.btnHotspots;
  gtCompareBtn.textContent = s.btnGt;
  snapshotBtn.textContent = s.btnSnapshot;
  shareBtn.textContent = s.btnShare;

  vLblEra.textContent = s.era;
  vLblMaterial.textContent = s.material;
  vLblDims.textContent = s.dimensions;

  hudTitleEl.textContent = s.hudTitle;
  hudSubtitle.textContent = s.hudSub;
  curatedViewsTitleEl.textContent = s.curatedViewsTitle;
  displaySettingsTitleEl.textContent = s.displaySettingsTitle;
  resetCamBtn.textContent = s.resetCam;
  envLabelEl.textContent = s.envLabel;
  envSelect.options[0].textContent = s.envDarkSpot;
  envSelect.options[1].textContent = s.envWarmGallery;
  envSelect.options[2].textContent = s.envCleanLight;
  envSelect.options[3].textContent = s.envCosmos;
  qualityLabelEl.textContent = s.qualityLabel;
  qualitySelect.options[0].textContent = s.qualityAuto;
  qualitySelect.options[1].textContent = s.qualityHigh;
  qualitySelect.options[2].textContent = s.qualityEco;
  voiceLabelEl.textContent = s.voiceNarration;
  showGuideBtn.textContent = s.showGuideAgain;
  techModeTitleEl.textContent = s.techModeTitle;

  guideHeadingEl.textContent = s.guideHeading;
  guideLeftTitleEl.textContent = s.guideLeftTitle;
  guideLeftDescEl.textContent = s.guideLeftDesc;
  guideRightTitleEl.textContent = s.guideRightTitle;
  guideRightDescEl.textContent = s.guideRightDesc;
  guideWheelTitleEl.textContent = s.guideWheelTitle;
  guideWheelDescEl.textContent = s.guideWheelDesc;
  dontShowLabelEl.textContent = s.dontShowAgain;
  gtTitleEl.textContent = s.gtTitle;
  dashErrorRetry.textContent = s.retry;

  renderDashboardCategories();
  renderDashboardGrid();
  if (selectedDashboardArtifact) showDashboardInfo(selectedDashboardArtifact, false);
  if (currentArtifact) {
    populateViewerInfo(currentArtifact);
    buildCuratedViews(currentArtifact);
    buildHotspots(currentArtifact);
    gtCaption.textContent = s.gtSubTpl(getLocalizedArtifact(currentArtifact, currentLang).name);
    overlayDirty = true;
  }
}

function toggleLanguage() {
  currentLang = currentLang === "vi" ? "en" : "vi";
  localStorage.setItem(LANG_KEY, currentLang);
  selectedCategory = null;
  applyLanguage();
}

dashLangBtn.addEventListener("click", toggleLanguage);
viewerLangBtn.addEventListener("click", toggleLanguage);

// ==================== DASHBOARD ====================
function renderDashboardCategories() {
  const allLabel = t().allCategory;
  if (!selectedCategory) selectedCategory = allLabel;
  const cats = [
    allLabel,
    ...new Set(catalog.map((a) => getLocalizedArtifact(a, currentLang).category).filter(Boolean)),
  ];
  dashCategories.innerHTML = "";
  cats.forEach((cat) => {
    const btn = document.createElement("button");
    btn.className = `cat-pill ${selectedCategory === cat ? "active" : ""}`;
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      selectedCategory = cat;
      renderDashboardCategories();
      renderDashboardGrid();
    });
    dashCategories.appendChild(btn);
  });
}

function showDashboardInfo(artifact, shouldPrefetch = true, shouldScroll = false) {
  selectedDashboardArtifact = artifact;
  const loc = getLocalizedArtifact(artifact, currentLang);
  infoCategory.textContent = loc.category || "—";
  infoThumb.src = artifact.thumbnailUrl || "";
  infoName.textContent = loc.name;
  infoDesc.textContent = loc.description || "";
  infoEra.textContent = loc.era || "—";
  infoMaterial.textContent = loc.material || "—";
  infoDims.textContent = loc.dimensions || "—";
  infoOrigin.textContent = loc.origin || "—";
  infoCurator.textContent = loc.curatorNote || "";
  dashInfoCard.classList.remove("hidden");
  if (shouldScroll && window.innerWidth <= 960) {
    dashInfoCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  if (artifact.thumbnailUrl) {
    dashAmbientBg.style.backgroundImage = `url("${artifact.thumbnailUrl}")`;
    dashAmbientBg.classList.add("active");
  }
  renderDashboardGrid();

  if (shouldPrefetch) prefetchArtifact(artifact);
}

function renderDashboardGrid() {
  const q = dashSearch.value.trim().toLowerCase();
  const allLabel = t().allCategory;
  dashGrid.innerHTML = "";

  const filtered = catalog.filter((a) => {
    const loc = getLocalizedArtifact(a, currentLang);
    const matchCat = !selectedCategory || selectedCategory === allLabel || loc.category === selectedCategory;
    const hay = `${loc.name} ${loc.category} ${loc.era} ${loc.material} ${loc.origin} ${loc.description}`.toLowerCase();
    return matchCat && (!q || hay.includes(q));
  });

  if (filtered.length === 0) {
    dashGrid.innerHTML = `<p style="color:var(--muted);">${t().noArtifacts}</p>`;
    return;
  }

  filtered.forEach((a) => {
    const loc = getLocalizedArtifact(a, currentLang);
    const card = document.createElement("div");
    card.className = `artifact-card ${selectedDashboardArtifact?.id === a.id ? "active" : ""}`;

    const img = document.createElement("img");
    img.src = a.thumbnailUrl || "";
    img.alt = loc.name || "";

    const body = document.createElement("div");
    body.className = "artifact-card-body";

    const title = document.createElement("div");
    title.className = "artifact-card-title";
    title.textContent = loc.name || "";

    const meta1 = document.createElement("div");
    meta1.className = "artifact-card-meta";
    meta1.textContent = `${loc.category || ""} • ${loc.era || ""}`;

    const meta2 = document.createElement("div");
    meta2.className = "artifact-card-meta";
    meta2.textContent = loc.dimensions || "";

    body.append(title, meta1, meta2);
    card.append(img, body);
    card.addEventListener("click", () => showDashboardInfo(a, true, true));
    dashGrid.appendChild(card);
  });
}

dashSearch.addEventListener("input", renderDashboardGrid);
dashInfoClose.addEventListener("click", () => {
  dashInfoCard.classList.add("hidden");
  dashAmbientBg.classList.remove("active");
  selectedDashboardArtifact = null;
  renderDashboardGrid();
});

enter3dBtn.addEventListener("click", () => {
  if (selectedDashboardArtifact) {
    const skip = localStorage.getItem(SKIP_GUIDE_KEY) === "1";
    openArtifactInViewer(selectedDashboardArtifact, 0, !skip);
  }
});

// ==================== VIEWER ====================
function selectCameraIndex(idx, smooth = true) {
  if (cameras.length === 0) return;
  const clamped = ((idx % cameras.length) + cameras.length) % cameras.length;
  camSelect.value = String(clamped);
  applyCameraPreset(cameras[clamped], smooth);
  if (currentArtifact) syncUrlState(currentArtifact.id, clamped);
}

function buildCuratedViews(artifact) {
  const loc = getLocalizedArtifact(artifact, currentLang);
  curatedViewsEl.innerHTML = "";
  const views = loc.curatedViews || [];
  if (views.length === 0) {
    curatedViewsEl.innerHTML = `<span style="color:var(--muted);font-size:11px;">${t().noCuratedViews}</span>`;
    return;
  }
  views.forEach((v) => {
    const btn = document.createElement("button");
    btn.className = "curated-btn";
    btn.textContent = v.label;
    btn.addEventListener("click", () => {
      stopGuidedTour();
      selectCameraIndex(v.cameraIndex, true);
    });
    curatedViewsEl.appendChild(btn);
  });
}

function buildHotspots(artifact) {
  const loc = getLocalizedArtifact(artifact, currentLang);
  hotspotsLayer.innerHTML = "";
  hotspotElements = [];
  hotspotCard.classList.add("hidden");

  const list = loc.hotspots || [];
  list.forEach((hs) => {
    const btn = document.createElement("button");
    btn.className = "hotspot-pin";
    btn.textContent = hs.label || "•";
    btn.title = hs.title;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      stopGuidedTour();
      if (window.innerWidth <= 900) {
        viewerInfoCard.classList.add("hidden");
        toggleInfoCardBtn.classList.remove("active");
      }
      hotspotTitle.textContent = hs.title;
      hotspotDesc.textContent = hs.description;
      hotspotCard.classList.remove("hidden");
      hotspotElements.forEach((item) => item.el.classList.toggle("active", item.hs.id === hs.id));
      if (hs.cameraIndex != null) selectCameraIndex(hs.cameraIndex, true);
      speakText(`${hs.title}. ${hs.description}`);
    });
    hotspotsLayer.appendChild(btn);
    hotspotElements.push({ hs, el: btn });
  });
  overlayDirty = true;
}

function updateHotspotPositions(viewMat, fx, fy) {
  if (!inViewer || !showHotspots || hotspotElements.length === 0) {
    hotspotsLayer.classList.add("hidden");
    return;
  }
  hotspotsLayer.classList.remove("hidden");
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cw = canvas.width || 1;
  const ch = canvas.height || 1;

  for (const item of hotspotElements) {
    const [wx, wy, wz] = item.hs.position;
    const cx = viewMat[0] * wx + viewMat[4] * wy + viewMat[8] * wz + viewMat[12];
    const cy = viewMat[1] * wx + viewMat[5] * wy + viewMat[9] * wz + viewMat[13];
    const cz = viewMat[2] * wx + viewMat[6] * wy + viewMat[10] * wz + viewMat[14];

    if (cz <= 0.15) {
      item.el.style.display = "none";
      continue;
    }
    const xNdc = (2.0 * fx / cw) * (cx / cz);
    const yNdc = -(2.0 * fy / ch) * (cy / cz);
    if (Math.abs(xNdc) > 1.05 || Math.abs(yNdc) > 1.05) {
      item.el.style.display = "none";
      continue;
    }
    item.el.style.display = "flex";
    item.el.style.left = `${(xNdc * 0.5 + 0.5) * vw}px`;
    item.el.style.top = `${(0.5 - yNdc * 0.5) * vh}px`;
  }
}

function populateViewerInfo(artifact) {
  const loc = getLocalizedArtifact(artifact, currentLang);
  artifactNameEl.textContent = loc.name;
  artifactDimsEl.textContent = `${loc.category || ""} • ${loc.dimensions || "—"}`;
  vInfoCategory.textContent = loc.category || "—";
  vInfoName.textContent = loc.name;
  vInfoDesc.textContent = loc.description || "";
  vInfoEra.textContent = loc.era || "—";
  vInfoMaterial.textContent = loc.material || "—";
  vInfoDims.textContent = loc.dimensions || "—";
}

async function openArtifactInViewer(artifact, initialCamIdx = 0, showOnboarding = true) {
  const seq = ++activeLoadSeq;
  stopGuidedTour();
  inViewer = true;
  dashboardView.classList.add("hidden");
  viewerView.classList.remove("hidden");
  updateTopbarHeight();
  resizeCanvas();

  currentArtifact = artifact;
  populateViewerInfo(artifact);

  camera.minDistance = artifact.bounds?.minDistance ?? 0.4;
  camera.maxDistance = artifact.bounds?.maxDistance ?? 25.0;
  if (renderer && artifact.pedestal) {
    renderer.pedestalCenter = artifact.pedestal.center || [0, 1.0, 0];
    renderer.pedestalRadius = artifact.pedestal.radius || 2.4;
  }

  buildCuratedViews(artifact);
  buildHotspots(artifact);
  overlayDirty = true;

  const loc = getLocalizedArtifact(artifact, currentLang);
  const guide = showOnboarding ? startOnboardingOverlay(loc.name, true) : null;

  if (!renderer) {
    const errMsg = webglError || t().errWebgl2;
    if (guide) guide.onError(errMsg);
    else setStatus(errMsg, true);
    return;
  }

  const [camRes, repRes] = await Promise.allSettled([
    artifact.camerasUrl ? fetch(artifact.camerasUrl) : Promise.reject(),
    artifact.reportUrl ? fetch(artifact.reportUrl) : Promise.reject(),
  ]);
  if (seq !== activeLoadSeq) return;

  cameras = [];
  camSelect.innerHTML = "";
  if (camRes.status === "fulfilled" && camRes.value.ok) {
    const parsedCams = await camRes.value.json();
    if (seq !== activeLoadSeq) return;
    cameras = parsedCams;
    cameras.forEach((c, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = `#${c.id} (${c.img_name})`;
      camSelect.appendChild(opt);
    });
    if (cameras.length > 0) selectCameraIndex(initialCamIdx, false);
  }

  statPsnr.textContent = "—";
  statSsim.textContent = "—";
  statLpips.textContent = "—";
  if (repRes.status === "fulfilled" && repRes.value.ok) {
    const rep = await repRes.value.json();
    if (seq !== activeLoadSeq) return;
    const m = rep.metrics || {};
    statPsnr.textContent = m.PSNR_mean != null ? `${m.PSNR_mean.toFixed(2)} dB` : "N/A";
    statSsim.textContent = m.SSIM_mean != null ? m.SSIM_mean.toFixed(4) : "N/A";
    statLpips.textContent = m.LPIPS_mean != null ? m.LPIPS_mean.toFixed(4) : "N/A";
  }

  gtCompareBtn.disabled = !artifact.gtUrl;
  if (artifact.gtUrl) {
    gtImage.src = artifact.gtUrl;
    gtCaption.textContent = t().gtSubTpl(loc.name);
  }

  try {
    const buf = await fetchBufferWithCache(artifact.splatUrl, (pct, detail) => {
      if (seq !== activeLoadSeq) return;
      if (guide) guide.onProgress(pct, detail);
      else setStatus(detail, true);
    });
    if (seq !== activeLoadSeq) return;
    const filename = artifact.splatUrl.split("/").pop() || "model.splat";
    loadModelBuffer(buf, filename);
    syncUrlState(artifact.id, parseInt(camSelect.value || "0", 10));
    overlayDirty = true;
    if (guide) guide.onLoaded();
  } catch (err) {
    if (seq !== activeLoadSeq) return;
    console.error(err);
    const errMsg = t().errModelLoad(err?.message || String(err));
    if (guide) guide.onError(errMsg);
    else setStatus(errMsg, true);
  }
}

function returnToDashboard() {
  activeLoadSeq++;
  closeOnboarding();
  stopGuidedTour();
  inViewer = false;
  autoOrbit = false;
  autoOrbitBtn.classList.remove("active");
  renderer?.disposeSplats();
  if (worker) {
    worker.terminate();
    worker = null;
  }
  recycledSortBuffer = null;
  viewerView.classList.add("hidden");
  dashboardView.classList.remove("hidden");
  syncUrlState(null, null);
}

// Viewer UI Listeners
backToDashBtn.addEventListener("click", returnToDashboard);

toggleInfoCardBtn.addEventListener("click", () => {
  const hidden = viewerInfoCard.classList.toggle("hidden");
  toggleInfoCardBtn.classList.toggle("active", !hidden);
  if (!hidden && window.innerWidth <= 900) {
    hotspotCard.classList.add("hidden");
    hotspotElements.forEach((item) => item.el.classList.remove("active"));
  }
});
vInfoClose.addEventListener("click", () => {
  viewerInfoCard.classList.add("hidden");
  toggleInfoCardBtn.classList.remove("active");
});

toggleHudBtn.addEventListener("click", () => {
  hud.classList.toggle("collapsed");
  toggleHudBtn.textContent = hud.classList.contains("collapsed") ? "+" : "−";
});

techToggleBtn.addEventListener("click", () => {
  const isHidden = techPanel.classList.toggle("hidden");
  techArrow.textContent = isHidden ? "▸" : "▾";
});

showGuideBtn.addEventListener("click", () => {
  const loc = currentArtifact ? getLocalizedArtifact(currentArtifact, currentLang) : null;
  startOnboardingOverlay(loc?.name || "3D", false);
});

guidedTourBtn.addEventListener("click", startGuidedTour);

autoOrbitBtn.addEventListener("click", () => {
  stopGuidedTour();
  autoOrbit = !autoOrbit;
  autoOrbitBtn.classList.toggle("active", autoOrbit);
});

pedestalToggleBtn.addEventListener("click", () => {
  if (!renderer) return;
  renderer.showPedestal = !renderer.showPedestal;
  pedestalToggleBtn.classList.toggle("active", renderer.showPedestal);
});

hotspotsToggleBtn.addEventListener("click", () => {
  showHotspots = !showHotspots;
  hotspotsToggleBtn.classList.toggle("active", showHotspots);
  if (!showHotspots) hotspotCard.classList.add("hidden");
  overlayDirty = true;
});

hotspotClose.addEventListener("click", () => {
  hotspotCard.classList.add("hidden");
  hotspotElements.forEach((item) => item.el.classList.remove("active"));
});

gtCompareBtn.addEventListener("click", () => gtModal.classList.remove("hidden"));
closeGtBtn.addEventListener("click", () => gtModal.classList.add("hidden"));

snapshotBtn.addEventListener("click", () => {
  if (!renderer || contextLost) return;
  const link = document.createElement("a");
  link.download = `${currentArtifact?.id || "3dgs"}_snapshot.png`;
  link.href = renderer.capturePngDataUrl();
  link.click();
});

shareBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(window.location.href);
    setStatus(t().shareCopied, true);
    setTimeout(() => setStatus("", false), 2200);
  } catch {
    setStatus(t().shareUpdated, true);
    setTimeout(() => setStatus("", false), 2200);
  }
});

camSelect.addEventListener("change", () => {
  const idx = parseInt(camSelect.value, 10);
  if (!isNaN(idx)) selectCameraIndex(idx, true);
});
prevCamBtn.addEventListener("click", () => selectCameraIndex(parseInt(camSelect.value || "0", 10) - 1, true));
nextCamBtn.addEventListener("click", () => selectCameraIndex(parseInt(camSelect.value || "0", 10) + 1, true));
resetCamBtn.addEventListener("click", () => selectCameraIndex(0, true));

scaleSlider.addEventListener("input", () => {
  const v = parseFloat(scaleSlider.value);
  if (renderer) renderer.splatScale = v;
  scaleVal.textContent = `${v.toFixed(2)}x`;
});

qualitySelect.addEventListener("change", () => { qualityMode = qualitySelect.value; });

envSelect.addEventListener("change", () => {
  if (renderer) renderer.envPreset = parseInt(envSelect.value, 10) || 0;
});

async function loadLocalModelFile(file) {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".splat") && !lower.endsWith(".ply")) {
    setStatus(t().errInvalidFileType, true);
    return;
  }
  try {
    activeLoadSeq++;
    const buf = await file.arrayBuffer();
    loadModelBuffer(buf, file.name);
    stopGuidedTour();
    currentArtifact = null;
    cameras = [];
    camSelect.innerHTML = "";
    curatedViewsEl.innerHTML = "";
    hotspotsLayer.innerHTML = "";
    hotspotElements = [];
    hotspotCard.classList.add("hidden");
    statPsnr.textContent = "—";
    statSsim.textContent = "—";
    statLpips.textContent = "—";
    gtCompareBtn.disabled = true;
    artifactNameEl.textContent = file.name;
    artifactDimsEl.textContent = t().localModelLabel;
    overlayDirty = true;
    syncUrlState(null, null);
  } catch (err) {
    console.error(err);
    setStatus(t().errModelLoad(err?.message || String(err)), true);
  }
}

dropZone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  fileInput.value = "";
  if (file) await loadLocalModelFile(file);
});

["dragenter", "dragover"].forEach((ev) => {
  window.addEventListener(ev, (e) => {
    if (!inViewer) return;
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
});
["dragleave", "drop"].forEach((ev) => {
  window.addEventListener(ev, (e) => {
    if (!inViewer) return;
    e.preventDefault();
    dropZone.classList.remove("dragover");
  });
});
window.addEventListener("drop", async (e) => {
  if (!inViewer) return;
  const file = e.dataTransfer?.files?.[0];
  if (file) await loadLocalModelFile(file);
});

// ==================== RENDER LOOP ====================
function getTargetDpr() {
  const native = window.devicePixelRatio || 1;
  if (qualityMode === "eco") return 1;
  if (qualityMode === "high") return native;
  return Math.min(native, 2);
}

const topbarEl = document.querySelector(".topbar");
function updateTopbarHeight() {
  if (!topbarEl || viewerView.classList.contains("hidden")) return;
  const h = Math.ceil(topbarEl.getBoundingClientRect().height);
  if (h > 0) {
    document.documentElement.style.setProperty("--topbar-h", `${h}px`);
  }
}

function resizeCanvas() {
  const dpr = getTargetDpr();
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width || window.innerWidth;
  const cssH = rect.height || window.innerHeight;
  const w = Math.max(1, Math.floor(cssW * dpr));
  const h = Math.max(1, Math.floor(cssH * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    overlayDirty = true;
  }
}

if (typeof ResizeObserver !== "undefined") {
  const viewerResizeObserver = new ResizeObserver(() => {
    if (!viewerView.classList.contains("hidden")) {
      resizeCanvas();
      updateTopbarHeight();
    }
  });
  viewerResizeObserver.observe(viewerView);
  if (topbarEl) viewerResizeObserver.observe(topbarEl);
}
window.addEventListener("resize", () => {
  if (!viewerView.classList.contains("hidden")) {
    resizeCanvas();
    updateTopbarHeight();
  }
});

let frameCount = 0;
let lastFpsTime = performance.now();
let lastFrameTime = performance.now();

// Ambient museum dust motes on Dashboard (paused while in 3D viewer)
const dustCtx = dashDustCanvas?.getContext("2d");
const dustMotes = Array.from({ length: 34 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 0.8 + Math.random() * 1.8,
  vx: (Math.random() - 0.5) * 0.012,
  vy: -0.008 - Math.random() * 0.014,
  a: 0.15 + Math.random() * 0.35,
}));

function stepDashboardDust(dt) {
  if (!dustCtx) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (dashDustCanvas.width !== w || dashDustCanvas.height !== h) {
    dashDustCanvas.width = w;
    dashDustCanvas.height = h;
  }
  dustCtx.clearRect(0, 0, w, h);
  for (const m of dustMotes) {
    m.x = (m.x + m.vx * dt + 1) % 1;
    m.y = (m.y + m.vy * dt + 1) % 1;
    dustCtx.fillStyle = `rgba(226, 232, 240, ${m.a})`;
    dustCtx.beginPath();
    dustCtx.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2);
    dustCtx.fill();
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (!inViewer) {
    stepDashboardDust(dt);
  } else if (renderer && !contextLost) {
    resizeCanvas();
    stepCameraTween(now);

    if (autoOrbit && !isDragging && !camTween) orbitBy(dt * 45, 0);

    const viewMat = getViewMatrixColMajor();
    if (workerReady && needsSort && !isSorting) {
      isSorting = true;
      needsSort = false;
      const sortMsg = { type: "sort", viewZ: [viewMat[2], viewMat[6], viewMat[10], viewMat[14]] };
      if (recycledSortBuffer) {
        sortMsg.recycleBuffer = recycledSortBuffer;
        recycledSortBuffer = null;
        worker.postMessage(sortMsg, [sortMsg.recycleBuffer]);
      } else {
        worker.postMessage(sortMsg);
      }
    }

    const fy = canvas.height * camera.fovScale;
    const fx = fy * camera.aspectFxFy;
    renderer.render(viewMat, fx, fy);
    if (overlayDirty) {
      updateHotspotPositions(viewMat, fx, fy);
      updateScaleBar(fy);
      overlayDirty = false;
    }

    frameCount++;
    if (now - lastFpsTime >= 500) {
      statFps.textContent = ((frameCount * 1000) / (now - lastFpsTime)).toFixed(0);
      frameCount = 0;
      lastFpsTime = now;
    }
  }

  requestAnimationFrame(frame);
}

// ==================== BOOTSTRAP ====================
let rafStarted = false;

async function init() {
  clearDashboardError();
  applyLanguage();
  if (webglError) {
    showDashboardError(webglError);
    enter3dBtn.disabled = true;
  }
  try {
    const catRes = await fetch("assets/artifacts.json");
    if (!catRes.ok) {
      throw new Error(`HTTP ${catRes.status}`);
    }
    const json = await catRes.json();
    museumMeta = json.museum || {};
    catalog = json.artifacts || [];

    dashTotalArtifacts.textContent = String(catalog.length);
    dashTotalCategories.textContent = String(new Set(catalog.map((a) => a.category).filter(Boolean)).size);

    applyLanguage();

    if (catalog.length > 0 && window.innerWidth > 900) {
      showDashboardInfo(catalog[0], true);
    }

    const params = new URLSearchParams(window.location.search);
    const reqArtifactId = params.get("artifact");
    const reqCamIdx = parseInt(params.get("cam") || "0", 10);
    if (reqArtifactId) {
      const found = catalog.find((a) => a.id === reqArtifactId);
      if (found) {
        await openArtifactInViewer(found, isNaN(reqCamIdx) ? 0 : reqCamIdx, false);
      }
    }
  } catch (err) {
    const msg = t().errCatalogLoad(err?.message || String(err));
    showDashboardError(msg, () => init());
    setStatus(msg, true);
    console.error(err);
  }

  if (!rafStarted) {
    rafStarted = true;
    requestAnimationFrame(frame);
  }
}

init();
