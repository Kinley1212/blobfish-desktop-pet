const pet = document.getElementById('pet');
const bubble = document.getElementById('bubble');
const taskBubble = document.getElementById('task-bubble');
const clockAlert = document.getElementById('clock-alert');
const clockDisplay = document.getElementById('clock-display');
const clockDisplayLabel = document.getElementById('clock-display-label');
const clockDisplayTime = document.getElementById('clock-display-time');
const clockAlertKind = document.getElementById('clock-alert-kind');
const clockAlertTitle = document.getElementById('clock-alert-title');
const clockAlertSnooze = document.getElementById('clock-alert-snooze');
const clockAlertDismiss = document.getElementById('clock-alert-dismiss');
const completionEffect = document.getElementById('completion-effect');
const performancePanel = document.getElementById('performance-panel');
const performanceSystem = document.getElementById('performance-system');
const performanceApp = document.getElementById('performance-app');
const clockProp = document.getElementById('clock-prop');
const petSurface = document.documentElement.dataset.petSurface || 'combined';
const isPetSurface = petSurface === 'pet';
const isSceneSurface = petSurface === 'scene';
const isAlertSurface = petSurface === 'alert';
const isCombinedSurface = petSurface === 'combined';
const uiI18n = globalThis.uiI18n;
const { buildCarouselLayout, nextTaskKey } = globalThis.taskCarouselModel;
const { applyDiyToSvg } = globalThis.diyModel;
const {
  applyAccessoriesToSvg,
  normalizeAccessories,
  resolveFaceId,
  sanitizeSvgTree,
  withAccessoryEquipped,
} = globalThis.accessoryModel;
const { pickExpression } = globalThis.expressionMoods;
const { calculateVisualTopOverflow } = globalThis.petVisualBounds;
const { layoutPetScene } = globalThis.petSceneLayout;
const { bootstrapRenderer, createAsyncGuard, createChatInviteIntent } = globalThis.rendererRuntime;

// The scene keeps an invisible alert only as a layout measuring proxy; the
// compact alert window is the sole interactive and accessible owner.
if (isSceneSurface) clockAlert.setAttribute('aria-hidden', 'true');

const VELOCITY_WINDOW_MS = 300;
const BLINK_MIN_MS = 3500;
const BLINK_MAX_MS = 9000;
const BLINK_DURATION_MS = 180;
const DOUBLE_BLINK_CHANCE = 0.12;
const TASK_ROTATION_MS = 1900;
// Minimum cumulative pointer movement (px) before a press-and-move counts as
// a drag. Below this it's treated as a click even if the hand wasn't
// perfectly still between mousedown and mouseup.
const DRAG_THRESHOLD_PX = 4;
// If the pointer hasn't moved for at least this long before release, the
// hand had already come to a stop - treat the release as velocity-free.
const STILL_THRESHOLD_MS = 60;
// Petting = stroking back and forth over the pet. We look at horizontal
// hover motion within a short window and require a few direction reversals
// plus enough total travel, then cool down so it doesn't fire repeatedly.
const PETTING_WINDOW_MS = 900;
const PETTING_MIN_REVERSALS = 3;
const PETTING_MIN_TRAVEL_PX = 44;
const PETTING_COOLDOWN_MS = 2600;
// Keep stroking and the streak builds; stop for this long and it resets, so
// the pet only "warms up" while you're actually still petting it.
const PETTING_STREAK_RESET_MS = 12000;
const PETTING_STREAK_DEEP_BLUSH = 3;
const BLUSH_DURATION_MS = 2600;
const CLOCK_ALERT_SCENE_PADDING = 14;

let bubbleTimer = null;
let taskStatusTimer = null;
let taskRotationTimer = null;
let terminalTaskStatusUntil = 0;
let pendingTaskStatus;
let taskCarouselItems = [];
let currentTaskKey = null;
let lastTaskStatusSignature = null;
const taskCardNodes = new Map();
let hitTimer = null;
let bumpTimer = null;
let dragging = false;
let movedDuringDrag = false;
let dragDistance = 0;
let moveHistory = []; // recent { t, dx, dy } samples, used to estimate release velocity
let isHoveringPet = false; // cursor is currently resting on the pet
let pettingHistory = []; // recent hover-move samples, used to detect back-and-forth stroking
let pettingCooldownUntil = 0; // suppresses repeat petting reactions for a short while
let blushTimer = null;
let pettingStreak = 0;
let lastPettingAt = 0;
let blinkTimer = null;
let speechActionTimer = null;
let completionEffectTimer = null;
let alarmPropMotionTimer = null;
let alarmPropExitTimer = null;
let alarmPropInitialized = false;
let alarmPropVisible = false;
let alarmPropTargetVisible = false;
let characterManifest = null;
let petScale = 1;
let petTopOffset = null;
let preferredBubblePlacement = 'above';
let clockSummary = {
  timer: null,
  nextAlarm: null,
  alerts: [],
  hasEnabledAlarm: false,
  showClockAccessory: false,
};
let diySpec = null;
let accessorySpec = null;
let accessoryCatalog = [];
// A speech line can pull a face for as long as its bubble is up; this holds
// the borrowed expression so the saved one can come back afterwards.
let moodExpressionId = null;
let moodExpressionTimer = null;
const petDialogueEnabled = !isAlertSurface
  && typeof window.petAPI.openChat === 'function'
  && typeof window.petAPI.onChatInvite === 'function'
  && typeof window.petAPI.onDialogueReaction === 'function';
const chatInviteIntent = petDialogueEnabled ? createChatInviteIntent() : null;
let renderedLookSignature = null; // the specs the SVG currently in the DOM was built from
let visualBoundsFrame = null;
let lastReportedVisualTopOverflow = null;
let uiLocale = uiI18n.DEFAULT_LOCALE;
let performancePanelEnabled = false;
let performancePanelSide = 'left';
let performancePanelVerticalPosition = 0.5;
let performancePanelDistance = 6;
let sceneLayoutState = null;
let sceneLayoutFrame = null;
let lastReportedSceneAlertBounds = undefined;
let renderedClockPropId = null;
const rendererAsyncGuard = createAsyncGuard({
  reportError({ error, label, shouldNotify, userMessage }) {
    console.error(`Renderer failed to ${label}`, error);
    if (shouldNotify) showBubble(userMessage || '剛才沒有接上……', 6000);
  },
});

function applyPetLayout(layout = {}) {
  const nextTopOffset = Number(layout.topOffset);
  if (Number.isFinite(nextTopOffset)) petTopOffset = Math.max(0, nextTopOffset);
  if (Number.isFinite(petTopOffset)) {
    document.documentElement.style.setProperty('--pet-top', `${petTopOffset}px`);
  }
  if (layout.bubblePlacement === 'below' || layout.bubblePlacement === 'above') {
    preferredBubblePlacement = layout.bubblePlacement;
    applyEffectiveBubblePlacement();
  }
  positionPerformancePanel();
}

function readSceneElementSize(element) {
  const bounds = typeof element.getBoundingClientRect === 'function'
    ? element.getBoundingClientRect()
    : null;
  const width = Math.ceil(Math.max(Number(bounds?.width) || 0, Number(element.offsetWidth) || 0));
  const height = Math.ceil(Math.max(Number(bounds?.height) || 0, Number(element.offsetHeight) || 0));
  return width > 0 && height > 0 ? { width, height } : null;
}

function setSceneElementRect(element, rect) {
  if (!rect) return;
  element.style.setProperty('--scene-left', `${Math.round(rect.x)}px`);
  element.style.setProperty('--scene-top', `${Math.round(rect.y)}px`);
}

function setSceneElementBounds(element, rect) {
  setSceneElementRect(element, rect);
  if (!rect) return;
  element.style.setProperty('--scene-width', `${rect.width}px`);
  element.style.setProperty('--scene-height', `${rect.height}px`);
}

function reportSceneAlertBounds(rect) {
  const normalized = rect ? {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  } : null;
  const signature = normalized ? JSON.stringify(normalized) : 'hidden';
  if (signature === lastReportedSceneAlertBounds) return;
  lastReportedSceneAlertBounds = signature;
  window.petAPI.reportSceneAlertBounds(normalized);
}

function renderSceneLayout() {
  sceneLayoutFrame = null;
  if (!isSceneSurface || !sceneLayoutState) return;
  try {
    const clockAlertContentSize = clockAlert.dataset.visible === 'true'
      ? readSceneElementSize(clockAlert)
      : null;
    const layout = layoutPetScene({
      canvas: sceneLayoutState.canvas,
      characterBounds: sceneLayoutState.characterBounds,
      clockPropRect: alarmPropVisible ? sceneLayoutState.clockPropBounds : null,
      timerSize: clockDisplay.dataset.visible === 'true' ? readSceneElementSize(clockDisplay) : null,
      clockAlertSize: clockAlertContentSize
        ? {
          width: clockAlertContentSize.width + CLOCK_ALERT_SCENE_PADDING * 2,
          height: clockAlertContentSize.height + CLOCK_ALERT_SCENE_PADDING * 2,
        }
        : null,
      taskSize: taskBubble.dataset.visible === 'true' ? readSceneElementSize(taskBubble) : null,
      speechSize: bubble.dataset.visible === 'true' ? readSceneElementSize(bubble) : null,
      completionSize: completionEffect.dataset.visible === 'true'
        ? readSceneElementSize(completionEffect)
        : null,
      performanceSize: performancePanel.dataset.visible === 'true'
        ? readSceneElementSize(performancePanel)
        : null,
      performanceSide: performancePanelSide,
      performanceVerticalPosition: performancePanelVerticalPosition,
      performanceDistance: performancePanelDistance,
    });
    setSceneElementRect(clockDisplay, layout.timerRect);
    setSceneElementRect(clockAlert, layout.clockAlertRect);
    setSceneElementBounds(clockProp, layout.clockPropRect);
    setSceneElementRect(taskBubble, layout.taskRect);
    setSceneElementRect(bubble, layout.speechRect);
    setSceneElementRect(performancePanel, layout.performanceRect);
    reportSceneAlertBounds(layout.clockAlertRect);
    if (layout.completionRect) {
      completionEffect.style.setProperty(
        '--scene-effect-left',
        `${Math.round(layout.completionRect.x + layout.completionRect.width / 2)}px`,
      );
      completionEffect.style.setProperty('--scene-effect-top', `${Math.round(layout.completionRect.y)}px`);
    }
  } catch (error) {
    console.error('Renderer failed to lay out the pet scene', error);
  }
}

function scheduleSceneLayout() {
  if (!isSceneSurface || !sceneLayoutState || sceneLayoutFrame !== null) return;
  const scheduleFrame = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (callback) => setTimeout(callback, 0);
  sceneLayoutFrame = scheduleFrame(renderSceneLayout);
}

function applySceneLayout(layout = {}) {
  if (!isSceneSurface) return;
  const canvas = layout.canvas;
  const characterBounds = layout.characterBounds;
  if (!canvas || !characterBounds) return;
  sceneLayoutState = { canvas, characterBounds, clockPropBounds: layout.clockPropBounds || null };
  renderClockProp();
  scheduleSceneLayout();
}

function applySceneConfig(config = {}) {
  uiLocale = uiI18n.applyDocument(document, config.uiLocale);
  performancePanelEnabled = config.performancePanelEnabled === true;
  performancePanelSide = config.performancePanelSide === 'right' ? 'right' : 'left';
  performancePanelVerticalPosition = Number.isFinite(Number(config.performancePanelVerticalPosition))
    ? Math.min(1, Math.max(0, Number(config.performancePanelVerticalPosition)))
    : 0.5;
  performancePanelDistance = Number.isFinite(Number(config.performancePanelDistance))
    ? Math.min(28, Math.max(2, Number(config.performancePanelDistance)))
    : 6;
  if (config.accessories !== undefined) accessorySpec = config.accessories;
  if (!performancePanelEnabled) performancePanel.dataset.visible = 'false';
  renderClockProp();
  scheduleSceneLayout();
  renderClockState(clockSummary);
}

function applyAlertConfig(config = {}) {
  uiLocale = uiI18n.applyDocument(document, config.uiLocale);
  renderClockState(clockSummary);
}

function applyEffectiveBubblePlacement() {
  const placement = clockSummary.timer ? 'above' : preferredBubblePlacement;
  bubble.dataset.placement = placement;
  taskBubble.dataset.placement = placement;
}

function formatClockDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function updateClockCountdown() {
  const timer = clockSummary.timer;
  if (!timer) return;
  const remainingMs = timer.state === 'running' ? timer.dueAtMs - Date.now() : timer.remainingMs;
  clockDisplayTime.textContent = formatClockDuration(remainingMs);
}

function selectedClockAccessory() {
  const spec = normalizeAccessories(accessorySpec);
  const accessoryId = spec.equipped.clock || 'alarm-clock';
  return accessoryCatalog.find((item) => item.id === accessoryId && item.slot === 'clock') || null;
}

function renderClockProp() {
  if (!isSceneSurface || !clockProp) return;
  const accessory = selectedClockAccessory();
  const visible = Boolean(alarmPropVisible && sceneLayoutState?.clockPropBounds && accessory);
  if (accessory && renderedClockPropId !== accessory.id) {
    clockProp.innerHTML = sanitizeSvg(accessory.svg);
    renderedClockPropId = accessory.id;
  }
  clockProp.dataset.visible = String(visible);
  scheduleSceneLayout();
}

function renderAlarmPropTarget() {
  if (isSceneSurface) renderClockProp();
  else renderAccessories();
}

function updateAlarmProp() {
  if (!isSceneSurface && !isCombinedSurface) return;
  const target = isSceneSurface ? clockProp : pet;
  const nextVisible = clockSummary.showClockAccessory === true;
  if (!alarmPropInitialized) {
    alarmPropInitialized = true;
    alarmPropTargetVisible = nextVisible;
    alarmPropVisible = nextVisible;
    renderAlarmPropTarget();
    return;
  }
  if (nextVisible === alarmPropTargetVisible) return;
  alarmPropTargetVisible = nextVisible;
  clearTimeout(alarmPropMotionTimer);
  clearTimeout(alarmPropExitTimer);
  target.classList.remove('alarm-clock-entering', 'alarm-clock-exiting');

  if (nextVisible) {
    alarmPropVisible = true;
    renderAlarmPropTarget();
    void target.offsetWidth;
    target.classList.add('alarm-clock-entering');
    alarmPropMotionTimer = setTimeout(() => {
      target.classList.remove('alarm-clock-entering');
    }, 560);
    return;
  }

  target.classList.add('alarm-clock-exiting');
  alarmPropExitTimer = setTimeout(() => {
    alarmPropVisible = false;
    target.classList.remove('alarm-clock-exiting');
    renderAlarmPropTarget();
  }, 460);
}

function renderClockState(summary = {}) {
  clockSummary = {
    timer: summary.timer || null,
    nextAlarm: summary.nextAlarm || null,
    alerts: Array.isArray(summary.alerts) ? summary.alerts : [],
    hasEnabledAlarm: Boolean(summary.hasEnabledAlarm),
    showClockAccessory: Boolean(summary.showClockAccessory),
  };
  document.body.classList.toggle(
    'clock-alarm-ringing',
    clockSummary.alerts.some((item) => item.sourceType === 'alarm'),
  );
  if (isSceneSurface || isCombinedSurface) {
    const timerAlert = clockSummary.alerts.find((alert) => alert.sourceType === 'timer');
    const showDisplay = Boolean(clockSummary.timer || timerAlert);
    document.body.classList.toggle('has-clock-display', showDisplay);
    clockDisplay.dataset.visible = String(showDisplay);
    if (clockSummary.timer) {
      clockDisplayLabel.textContent = clockSummary.timer.label || (
        clockSummary.timer.state === 'paused' ? 'PAUSED' : 'TIMER'
      );
      updateClockCountdown();
    } else if (timerAlert) {
      clockDisplayLabel.textContent = timerAlert.label || 'TIMER';
      clockDisplayTime.textContent = '00:00';
    }

  }

  if (isSceneSurface || isAlertSurface || isCombinedSurface) {
    const alert = clockSummary.alerts[0];
    document.body.classList.toggle('has-clock-alert', Boolean(alert));
    clockAlert.dataset.visible = String(Boolean(alert));
    if (alert) {
      clockAlertKind.textContent = alert.sourceType === 'alarm'
        ? uiI18n.t(uiLocale, '闹钟到了')
        : uiI18n.t(uiLocale, '计时结束');
      clockAlertTitle.textContent = alert.label || uiI18n.t(uiLocale, '时间到了');
      clockAlertSnooze.dataset.alertId = alert.id;
      clockAlertDismiss.dataset.alertId = alert.id;
    } else {
      delete clockAlertSnooze.dataset.alertId;
      delete clockAlertDismiss.dataset.alertId;
    }
    if (isSceneSurface || isCombinedSurface) {
      applyEffectiveBubblePlacement();
      scheduleSceneLayout();
    }
  }
  if (isSceneSurface || isCombinedSurface) {
    updateAlarmProp();
    if (isCombinedSurface) scheduleVisualBoundsMeasurement();
  }
}

// Both the DIY spec and the equipped accessories change the SVG structurally,
// so they share one "is what's on screen still current?" check.
function lookSignature() {
  return JSON.stringify([diySpec, accessorySpec]);
}

function applyPetConfig(config = {}) {
  if (isSceneSurface) return applySceneConfig(config);
  if (isAlertSurface) return applyAlertConfig(config);
  uiLocale = uiI18n.applyDocument(document, config.uiLocale);
  performancePanelEnabled = config.performancePanelEnabled === true;
  performancePanelSide = config.performancePanelSide === 'right' ? 'right' : 'left';
  performancePanelVerticalPosition = Number.isFinite(Number(config.performancePanelVerticalPosition))
    ? Math.min(1, Math.max(0, Number(config.performancePanelVerticalPosition)))
    : 0.5;
  performancePanelDistance = Number.isFinite(Number(config.performancePanelDistance))
    ? Math.min(28, Math.max(2, Number(config.performancePanelDistance)))
    : 6;
  performancePanel.dataset.visible = String(performancePanelEnabled);
  const nextScale = Number(config.scale);
  petScale = Number.isFinite(nextScale) ? Math.min(1.5, Math.max(0.65, nextScale)) : 1;
  applyPetLayout(config);
  // A shape preset swaps SVG nodes outright, so the only reliable way to move
  // between presets is to rebuild the character from its untouched art.
  if (config.customization !== undefined) diySpec = config.customization;
  if (config.accessories !== undefined) accessorySpec = config.accessories;
  if (config.customization !== undefined || config.accessories !== undefined) {
    if (characterManifest && lookSignature() !== renderedLookSignature) {
      return installCharacterPack();
    }
  }
  if (!characterManifest) return;
  const width = characterManifest.size.width * petScale;
  const height = characterManifest.size.height * petScale;
  pet.style.width = `${width}px`;
  pet.style.height = `${height}px`;
  document.documentElement.style.setProperty('--pet-height', `${height}px`);
  positionPerformancePanel();
  scheduleVisualBoundsMeasurement();
}

function positionPerformancePanel() {
  if (isSceneSurface) {
    scheduleSceneLayout();
    return;
  }
  if (!characterManifest) return;
  const petWidth = characterManifest.size.width * petScale;
  const petHeight = characterManifest.size.height * petScale;
  const panelHeight = performancePanel.offsetHeight || 40;
  const top = (Number.isFinite(petTopOffset) ? petTopOffset : 0)
    + Math.max(0, petHeight - panelHeight) * performancePanelVerticalPosition;
  const horizontalOffset = petWidth / 2 + performancePanelDistance;
  performancePanel.style.setProperty('--performance-panel-top', `${top}px`);
  performancePanel.style.setProperty(
    '--performance-panel-left',
    `calc(50% ${performancePanelSide === 'left' ? '-' : '+'} ${horizontalOffset}px)`,
  );
  performancePanel.style.setProperty(
    '--performance-panel-shift-x',
    performancePanelSide === 'left' ? '-100%' : '0%',
  );
}

function formatPerformancePercent(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${Math.round(Math.max(0, Math.min(100, number)))}%` : '--';
}

function renderPerformanceSample(sample) {
  if (!performancePanelEnabled || !sample) {
    performancePanel.dataset.visible = 'false';
    scheduleSceneLayout();
    return;
  }
  performanceSystem.textContent = `CPU ${formatPerformancePercent(sample.systemCpuPercent)} · RAM ${formatPerformancePercent(sample.systemMemoryPercent)}`;
  const memoryMb = Number(sample.appMemoryMb);
  performanceApp.textContent = `${uiLocale === 'en' ? 'Pet' : '水滴鱼'} CPU ${formatPerformancePercent(sample.appCpuPercent)} · RAM ${formatPerformancePercent(sample.appMemoryPercent)} · ${Number.isFinite(memoryMb) ? Math.round(Math.max(0, memoryMb)) : '--'} MB`;
  performancePanel.dataset.visible = 'true';
  scheduleSceneLayout();
}

function sanitizeSvg(svgText) {
  const parser = new DOMParser();
  const documentNode = parser.parseFromString(svgText, 'image/svg+xml');
  if (documentNode.querySelector('parsererror')) {
    throw new Error('Character pack contains invalid SVG');
  }

  const svgRoot = sanitizeSvgTree(documentNode.documentElement);
  if (!svgRoot) throw new Error('Character pack does not contain SVG art');

  return svgRoot.outerHTML;
}

// The worn accessories, with a temporary mood expression standing in for the
// saved one while a line is being spoken.
function accessorySpecWithMood() {
  let spec = normalizeAccessories(accessorySpec);
  const selectedClock = spec.equipped.clock || 'alarm-clock';
  spec = withAccessoryEquipped(spec, 'clock', null);
  if (alarmPropVisible) spec = withAccessoryEquipped(spec, 'clock', selectedClock);
  if (moodExpressionId) spec.equipped.face = moodExpressionId;
  return spec;
}

function renderAccessories() {
  const svgRoot = pet.querySelector('svg');
  if (!svgRoot || !characterManifest) return;
  applyAccessoriesToSvg(svgRoot, characterManifest, accessoryCatalog, accessorySpecWithMood());
  scheduleVisualBoundsMeasurement();
}

function scheduleVisualBoundsMeasurement() {
  if (isSceneSurface || isAlertSurface) return;
  if (visualBoundsFrame !== null) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(visualBoundsFrame);
    else clearTimeout(visualBoundsFrame);
  }
  const scheduleFrame = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (callback) => setTimeout(callback, 0);
  visualBoundsFrame = scheduleFrame(() => {
    visualBoundsFrame = null;
    const svgRoot = pet.querySelector('svg');
    const viewBox = svgRoot?.viewBox?.baseVal;
    if (!svgRoot || typeof svgRoot.getBBox !== 'function' || !viewBox) return;

    try {
      const contentBounds = svgRoot.getBBox();
      const width = pet.clientWidth || characterManifest?.size?.width * petScale;
      const height = pet.clientHeight || characterManifest?.size?.height * petScale;
      const layoutTop = Number(pet.offsetTop);
      const topShift = Number.isFinite(layoutTop) && Number.isFinite(petTopOffset)
        ? layoutTop - petTopOffset
        : 0;
      const measured = calculateVisualTopOverflow(
        viewBox,
        contentBounds,
        { width, height, topShift },
      );
      // Round upward to half a pixel: this avoids sub-pixel clipping while
      // keeping repeated Chromium layout measurements stable.
      const topOverflow = Math.ceil(measured * 2) / 2;
      if (
        Number.isFinite(lastReportedVisualTopOverflow)
        && Math.abs(topOverflow - lastReportedVisualTopOverflow) < 0.25
      ) return;
      lastReportedVisualTopOverflow = topOverflow;
      window.petAPI.reportVisualBounds({ topOverflow });
    } catch (error) {
      console.error('Renderer failed to measure the visible pet bounds', error);
    }
  });
}

function clearMoodExpression() {
  clearTimeout(moodExpressionTimer);
  moodExpressionTimer = null;
  if (!moodExpressionId) return;
  moodExpressionId = null;
  renderAccessories();
}

function faceIsBundled(faceId) {
  return Boolean(resolveFaceId(faceId, characterManifest, accessoryCatalog));
}

// Wears an expression for a while, then hands the slot back to whatever the
// user picked. Used both by speech moods and by dialogue reactions.
function wearMoodExpression(faceId, durationMs) {
  const resolvedFaceId = resolveFaceId(faceId, characterManifest, accessoryCatalog);
  if (!resolvedFaceId || !faceIsBundled(resolvedFaceId)) {
    clearMoodExpression();
    return;
  }
  clearTimeout(moodExpressionTimer);
  moodExpressionId = resolvedFaceId;
  renderAccessories();
  moodExpressionTimer = setTimeout(clearMoodExpression, Math.max(800, durationMs || 0));
}

// Sometimes a line comes with a face. It lasts as long as the bubble does, and
// only borrows the slot - whatever the user picked is restored afterwards.
function showMoodExpression(event, durationMs) {
  const faces = accessoryCatalog
    .filter((item) => item.slot === 'face' && !item.nativeExpression)
    .map((item) => item.id);
  if (faces.length === 0) return;
  wearMoodExpression(pickExpression(event, { available: faces }), durationMs);
}

function applyCharacterPack(pack) {
  clearTimeout(blinkTimer);
  const svg = sanitizeSvg(pack.svg);
  document.querySelectorAll('style[data-character-style]').forEach((element) => element.remove());

  characterManifest = pack.manifest;
  accessoryCatalog = Array.isArray(pack.accessories) ? pack.accessories : [];
  pet.dataset.character = pack.manifest.id;
  for (const style of pack.styles) {
    const styleElement = document.createElement('style');
    styleElement.dataset.characterStyle = style.path;
    styleElement.textContent = style.css;
    document.head.appendChild(styleElement);
  }
  pet.innerHTML = svg;
  const svgRoot = pet.querySelector('svg');
  applyDiyToSvg(svgRoot, diySpec, pack.manifest);
  lastReportedVisualTopOverflow = null;
  renderAccessories();
  renderedLookSignature = lookSignature();
  applyPetConfig({ scale: petScale });
  scheduleBlink(300);
}

async function installCharacterPack() {
  applyCharacterPack(await window.petAPI.getCharacterPack());
}

function applySceneCharacterPack(pack) {
  characterManifest = pack.manifest;
  accessoryCatalog = Array.isArray(pack.accessories) ? pack.accessories : [];
  renderedClockPropId = null;
  renderClockProp();
}

async function installSceneCharacterPack() {
  applySceneCharacterPack(await window.petAPI.getCharacterPack());
}

function scheduleBlink(delayOverride) {
  clearTimeout(blinkTimer);
  const delay = Number.isFinite(delayOverride)
    ? delayOverride
    : BLINK_MIN_MS + Math.random() * (BLINK_MAX_MS - BLINK_MIN_MS);

  blinkTimer = setTimeout(() => {
    if (dragging || pet.classList.contains('hit') || pet.classList.contains('bump')) {
      scheduleBlink(900);
      return;
    }

    const eyes = [...pet.querySelectorAll('.eye')];
    if (eyes.length === 0) return;
    eyes.forEach((eye) => eye.classList.remove('is-blinking'));
    void pet.offsetWidth;
    eyes.forEach((eye) => eye.classList.add('is-blinking'));

    setTimeout(() => {
      eyes.forEach((eye) => eye.classList.remove('is-blinking'));
      if (Math.random() < DOUBLE_BLINK_CHANCE) {
        scheduleBlink(170);
      } else {
        scheduleBlink();
      }
    }, BLINK_DURATION_MS);
  }, delay);
}

function hideBubble() {
  chatInviteIntent?.invalidate();
  bubble.style.opacity = '0';
  bubble.dataset.visible = 'false';
  scheduleSceneLayout();
}

function showBubble(text, duration, options = {}) {
  chatInviteIntent?.invalidate();
  bubble.textContent = text;
  bubble.style.opacity = '1';
  bubble.dataset.visible = 'true';
  scheduleSceneLayout();
  clearTimeout(bubbleTimer);
  if (options.chatInvite) chatInviteIntent?.activate(duration);
  bubbleTimer = setTimeout(() => {
    hideBubble();
  }, duration);
}

function setDirection(dir) {
  const normalized = dir >= 0 ? 1 : -1;
  pet.style.setProperty('--dir', normalized);
  clockProp.style.setProperty('--dir', normalized);
}

function applyAgentState(state) {
  const allowedMotions = new Set(['idle', 'roam', 'working', 'waiting']);
  pet.dataset.motion = allowedMotions.has(state.motion) ? state.motion : 'idle';
}

function isTerminalTaskState(state) {
  return state === 'completed' || state === 'ended' || state === 'failed';
}

function taskItemKey(item, index) {
  if (typeof item?.taskKey === 'string' && item.taskKey) return item.taskKey;
  return `${item?.provider || 'task'}:${item?.title || 'untitled'}:${index}`;
}

function normalizeTaskItems(status) {
  if (!status) return [];
  const source = Array.isArray(status.items) && status.items.length ? status.items : [status];
  const seen = new Set();
  return source.flatMap((item, index) => {
    if (!item || typeof item.title !== 'string') return [];
    const state = ['running', 'waiting', 'ended', 'completed', 'failed'].includes(item.state)
      ? item.state
      : 'running';
    const taskKey = taskItemKey(item, index);
    if (seen.has(taskKey)) return [];
    seen.add(taskKey);
    return [{
      taskKey,
      state,
      title: item.title.trim().slice(0, 120),
      provider: item.provider,
    }];
  }).filter((item) => item.title);
}

function taskStatusSignature(status, items) {
  if (!status) return 'none';
  return JSON.stringify({
    taskKey: taskItemKey(status, 0),
    state: status.state,
    title: status.title,
    items: items.map(({ taskKey, state, title }) => [taskKey, state, title]),
  });
}

function createTaskCard(taskKey) {
  const card = document.createElement('div');
  card.className = 'task-card';
  card.dataset.depth = 'hidden';
  card.dataset.taskKey = taskKey;

  const icon = document.createElement('span');
  icon.className = 'task-status-icon';
  icon.setAttribute('aria-hidden', 'true');
  const title = document.createElement('span');
  title.className = 'task-title';
  const count = document.createElement('span');
  count.className = 'task-count';
  count.hidden = true;
  card.append(icon, title, count);
  taskBubble.append(card);
  taskCardNodes.set(taskKey, card);
  return card;
}

function updateTaskCard(card, item, depth, position, total, visible) {
  card.dataset.state = item.state;
  card.dataset.depth = visible ? String(depth) : 'hidden';
  card.setAttribute('aria-hidden', depth === 0 ? 'false' : 'true');
  card.querySelector('.task-title').textContent = item.title;
  card.querySelector('.task-status-icon').textContent = item.state === 'completed'
    ? '✓'
    : item.state === 'ended'
      ? '•'
      : item.state === 'failed'
        ? '!'
        : item.state === 'waiting'
          ? '…'
          : '';
  const count = card.querySelector('.task-count');
  count.hidden = depth !== 0 || total <= 1;
  count.textContent = depth === 0 && total > 1 ? `${position}/${total}` : '';
}

function renderTaskCarousel() {
  clearTimeout(taskRotationTimer);
  if (taskCarouselItems.length === 0) {
    taskBubble.dataset.visible = 'false';
    taskBubble.removeAttribute('aria-label');
    document.body.classList.remove('has-task-bubble');
    for (const card of taskCardNodes.values()) card.remove();
    taskCardNodes.clear();
    currentTaskKey = null;
    scheduleSceneLayout();
    return;
  }

  const layout = buildCarouselLayout(taskCarouselItems, currentTaskKey);
  const frontIndex = layout.frontIndex;
  currentTaskKey = layout.frontTaskKey;
  const activeKeys = new Set(taskCarouselItems.map((item) => item.taskKey));
  for (const [taskKey, card] of taskCardNodes) {
    if (!activeKeys.has(taskKey)) {
      card.remove();
      taskCardNodes.delete(taskKey);
    }
  }

  layout.entries.forEach(({ item, depth, visible }) => {
    const card = taskCardNodes.get(item.taskKey) || createTaskCard(item.taskKey);
    updateTaskCard(card, item, depth, layout.position, layout.total, visible);
  });

  const front = taskCarouselItems[frontIndex];
  const stateLabel = front.state === 'running'
    ? (uiLocale === 'en' ? 'Running' : '进行中')
    : front.state === 'waiting'
      ? (uiLocale === 'en' ? 'Awaiting approval' : '等待确认')
      : front.state === 'completed'
        ? (uiLocale === 'en' ? 'Completed' : '已完成')
        : front.state === 'ended'
          ? (uiLocale === 'en' ? 'Ended' : '已结束')
          : (uiLocale === 'en' ? 'Failed' : '失败');
  taskBubble.dataset.visible = 'true';
  taskBubble.setAttribute(
    'aria-label',
    uiLocale === 'en'
      ? `${front.title}: ${stateLabel}${layout.total > 1 ? `, task ${layout.position} of ${layout.total}` : ''}`
      : `${front.title}：${stateLabel}${layout.total > 1 ? `，第 ${layout.position} 个，共 ${layout.total} 个任务` : ''}`,
  );
  document.body.classList.add('has-task-bubble');
  scheduleSceneLayout();

  if (taskCarouselItems.length > 1 && !isTerminalTaskState(front.state)) {
    taskRotationTimer = setTimeout(() => {
      currentTaskKey = nextTaskKey(taskCarouselItems, currentTaskKey);
      renderTaskCarousel();
    }, TASK_ROTATION_MS);
  }
}

function renderTaskStatus(status, options = {}) {
  const items = normalizeTaskItems(status);
  const signature = taskStatusSignature(status, items);
  const requestedTaskKey = items.find((item) => item.taskKey === status?.taskKey)?.taskKey
    || items[0]?.taskKey
    || null;
  if (!options.force && signature === lastTaskStatusSignature && requestedTaskKey === currentTaskKey) return;

  const terminalIncoming = isTerminalTaskState(status?.state);
  const current = taskCarouselItems.find((item) => item.taskKey === currentTaskKey);
  const failedStatusIsProtected = current?.state === 'failed' && Date.now() < terminalTaskStatusUntil;
  if (!options.force && failedStatusIsProtected && !terminalIncoming && status?.state !== 'waiting') {
    pendingTaskStatus = status;
    return;
  }

  clearTimeout(taskStatusTimer);
  clearTimeout(taskRotationTimer);
  terminalTaskStatusUntil = 0;
  pendingTaskStatus = undefined;
  lastTaskStatusSignature = signature;
  taskCarouselItems = items;

  currentTaskKey = requestedTaskKey;
  renderTaskCarousel();

  if (terminalIncoming) {
    const durationMs = status.state === 'failed' ? 3600 : 2800;
    terminalTaskStatusUntil = Date.now() + durationMs;
    taskStatusTimer = setTimeout(() => {
      terminalTaskStatusUntil = 0;
      const nextStatus = pendingTaskStatus !== undefined ? pendingTaskStatus : (status.next || null);
      pendingTaskStatus = undefined;
      renderTaskStatus(nextStatus, { force: true });
    }, durationMs);
  }
}

function triggerSpeechAction(action) {
  clearTimeout(speechActionTimer);
  pet.classList.remove('is-success', 'is-failed');
  if (action !== 'success' && action !== 'failed') return;
  void pet.offsetWidth;
  pet.classList.add(action === 'success' ? 'is-success' : 'is-failed');
  speechActionTimer = setTimeout(() => {
    pet.classList.remove('is-success', 'is-failed');
  }, action === 'success' ? 750 : 950);
}

function triggerPetEffect(effect = {}) {
  if (effect.type !== 'task-completed' && effect.type !== 'clock-completed') return;
  if (isPetSurface || isCombinedSurface) triggerSpeechAction('success');
  if (isSceneSurface || isCombinedSurface) {
    clearTimeout(completionEffectTimer);
    completionEffect.classList.remove('is-all');
    completionEffect.dataset.visible = 'false';
    void completionEffect.offsetWidth;
    const isAllTasks = effect.type === 'task-completed' && effect.all === true;
    completionEffect.classList.toggle('is-all', isAllTasks);
    completionEffect.dataset.visible = 'true';
    scheduleSceneLayout();
    completionEffectTimer = setTimeout(() => {
      completionEffect.dataset.visible = 'false';
      completionEffect.classList.remove('is-all');
      scheduleSceneLayout();
    }, isAllTasks ? 2000 : 1400);
  }
}

function triggerPetAction(message = {}) {
  if (message.action !== 'exit') return;
  const requestedDuration = Number(message.durationMs);
  const durationMs = Number.isFinite(requestedDuration)
    ? Math.min(5000, Math.max(200, requestedDuration))
    : 1700;
  clearTimeout(blinkTimer);
  clearTimeout(hitTimer);
  clearTimeout(bumpTimer);
  clearTimeout(speechActionTimer);
  clearTimeout(taskStatusTimer);
  clearTimeout(taskRotationTimer);
  terminalTaskStatusUntil = 0;
  pendingTaskStatus = undefined;
  renderTaskStatus(null, { force: true });
  pet.classList.remove('hit', 'bump', 'dragging', 'is-success', 'is-failed', 'is-exiting');
  pet.style.setProperty('--exit-duration', `${durationMs}ms`);
  void pet.offsetWidth;
  pet.classList.add('is-exiting');
}

function triggerBump() {
  pet.classList.remove('bump');
  void pet.offsetWidth;
  pet.classList.add('bump');

  // Without this, 'bump' stays on the element forever after the first wall
  // hit. #pet.bump and #pet.hit have equal CSS specificity, and #pet.bump
  // is declared later in the stylesheet, so a stuck 'bump' class silently
  // wins the `animation` property over every future 'hit' click - the click
  // handler still fires and adds 'hit', but nothing visibly plays.
  clearTimeout(bumpTimer);
  bumpTimer = setTimeout(() => {
    pet.classList.remove('bump');
  }, 320);
}

function triggerBlush(streak = 1) {
  pet.classList.add('is-blushing');
  pet.classList.toggle('is-blushing-deep', streak >= PETTING_STREAK_DEEP_BLUSH);
  clearTimeout(blushTimer);
  blushTimer = setTimeout(() => {
    pet.classList.remove('is-blushing', 'is-blushing-deep');
  }, BLUSH_DURATION_MS);
}

// Counts how many times in a row the pet has been stroked without a long
// pause, so the reaction can build up instead of repeating the same beat.
function advancePettingStreak() {
  const now = performance.now();
  pettingStreak = now - lastPettingAt <= PETTING_STREAK_RESET_MS ? pettingStreak + 1 : 1;
  lastPettingAt = now;
  return pettingStreak;
}

// Records a horizontal hover-move sample and decides whether the recent
// motion looks like stroking (enough back-and-forth reversals and travel).
// Returns true exactly once per gesture, then starts a cooldown.
function detectPetting(dx) {
  const now = performance.now();
  pettingHistory.push({ t: now, dx });
  const cutoff = now - PETTING_WINDOW_MS;
  while (pettingHistory.length && pettingHistory[0].t < cutoff) {
    pettingHistory.shift();
  }
  if (now < pettingCooldownUntil) return false;

  let reversals = 0;
  let travel = 0;
  let lastSign = 0;
  for (const sample of pettingHistory) {
    travel += Math.abs(sample.dx);
    const sign = Math.sign(sample.dx);
    if (sign !== 0) {
      if (lastSign !== 0 && sign !== lastSign) reversals += 1;
      lastSign = sign;
    }
  }

  if (reversals >= PETTING_MIN_REVERSALS && travel >= PETTING_MIN_TRAVEL_PX) {
    pettingCooldownUntil = now + PETTING_COOLDOWN_MS;
    pettingHistory = [];
    return true;
  }
  return false;
}

function applyHoverAt(x, y) {
  // The scene stays permanently click-through, while the compact alert is a
  // normal interactive window. Neither should depend on forwarded hover
  // events from an ignored Windows BrowserWindow.
  if (isSceneSurface || isAlertSurface) return;
  if (dragging) return;
  const el = document.elementFromPoint(x, y);
  const hoverTarget = isPetSurface ? '#pet' : '#pet, #clock-alert';
  const hovering = !!(el && el.closest(hoverTarget));
  window.petAPI.setIgnoreMouse(!hovering);
  if (hovering !== isHoveringPet) {
    isHoveringPet = hovering;
    // Hovering holds the pet still so it doesn't swim out from under the
    // cursor; the main process folds this into isMovementPaused().
    window.petAPI.setHoverPaused(hovering);
    if (!hovering) pettingHistory = [];
  }
}

window.petAPI.onDirection((dir) => {
  if (!isAlertSurface) setDirection(dir);
});
window.petAPI.onSpeech((message) => {
  if (isSceneSurface || isCombinedSurface) showBubble(message.text, message.durationMs);
  if (isPetSurface || isCombinedSurface) {
    showMoodExpression(message.event, message.durationMs);
    triggerSpeechAction(message.action);
  }
});
window.petAPI.onAgentState((state) => {
  if (isPetSurface || isCombinedSurface) applyAgentState(state);
});
window.petAPI.onTaskStatus((state) => {
  if (isSceneSurface || isCombinedSurface) renderTaskStatus(state);
});
window.petAPI.onClockState((state) => renderClockState(state));
window.petAPI.onPerformanceSample((sample) => {
  if (isSceneSurface || isCombinedSurface) renderPerformanceSample(sample);
});
window.petAPI.onCharacterPack((pack) => {
  if (isSceneSurface) applySceneCharacterPack(pack);
  else if (isPetSurface || isCombinedSurface) applyCharacterPack(pack);
});
window.petAPI.onPetLayout((layout) => {
  if (isPetSurface || isCombinedSurface) applyPetLayout(layout);
});
window.petAPI.onSceneLayout((layout) => applySceneLayout(layout));
window.petAPI.onPetConfig((config) => {
  void rendererAsyncGuard.run(
    'apply pet config',
    () => applyPetConfig(config),
    { userMessage: '形象設定沒有接上……' },
  );
});
if (petDialogueEnabled) {
  window.petAPI.onDialogueReaction((reaction) => {
    if (reaction.text) showBubble(reaction.text, reaction.durationMs);
    wearMoodExpression(reaction.face, reaction.durationMs);
  });
  window.petAPI.onChatInvite((invite) => {
    showBubble(invite.text, invite.durationMs, { chatInvite: true });
    // A hopeful little face while it waits to be clicked.
    wearMoodExpression('face-coy', invite.durationMs);
  });
}
window.petAPI.onBump(() => {
  if (isPetSurface || isCombinedSurface) triggerBump();
});
window.petAPI.onPetAction((action) => {
  if (isPetSurface || isCombinedSurface) triggerPetAction(action);
});
window.petAPI.onPetEffect((effect) => {
  if (isSceneSurface || isCombinedSurface) triggerPetEffect(effect);
});
if (isCombinedSurface) {
  void rendererAsyncGuard.run('bootstrap', () => bootstrapRenderer({
    applyAgentState,
    applyPetConfig,
    guard: rendererAsyncGuard,
    installCharacterPack,
    petAPI: window.petAPI,
    renderTaskStatus,
  }));
} else if (isPetSurface) {
  void rendererAsyncGuard.run('install character pack', installCharacterPack);
  void rendererAsyncGuard.run(
    'read agent state',
    async () => applyAgentState(await window.petAPI.getAgentState()),
  );
  void rendererAsyncGuard.run(
    'read pet config',
    async () => applyPetConfig(await window.petAPI.getPetConfig()),
  );
} else if (isSceneSurface) {
  void rendererAsyncGuard.run('install scene character pack', installSceneCharacterPack);
  void rendererAsyncGuard.run(
    'read pet config',
    async () => applySceneConfig(await window.petAPI.getPetConfig()),
  );
  void rendererAsyncGuard.run(
    'read task status',
    async () => renderTaskStatus(await window.petAPI.getTaskStatus()),
  );
} else {
  void rendererAsyncGuard.run(
    'read alert config',
    async () => applyAlertConfig(await window.petAPI.getPetConfig()),
  );
}
void rendererAsyncGuard.run(
  'read clock state',
  async () => renderClockState(await window.petAPI.getClockSummary()),
);
if (isSceneSurface || isCombinedSurface) {
  void rendererAsyncGuard.run(
    'read performance sample',
    async () => renderPerformanceSample(await window.petAPI.getPerformanceSample()),
  );
}
// The window can move on its own (autonomous swimming, flinging) without the
// cursor ever moving, so mousemove alone isn't enough to keep click-through
// in sync - the main process calls this after every such move with the
// cursor's position in this window's own coordinates.
window.petAPI.onCheckHover((x, y) => applyHoverAt(x, y));

if (isSceneSurface && typeof ResizeObserver === 'function') {
  const sceneResizeObserver = new ResizeObserver(() => scheduleSceneLayout());
  [bubble, taskBubble, clockAlert, clockDisplay, completionEffect, performancePanel]
    .forEach((element) => sceneResizeObserver.observe(element));
}

clockAlertSnooze.addEventListener('click', () => {
  const id = clockAlertSnooze.dataset.alertId;
  if (!id) return;
  void rendererAsyncGuard.run(
    'snooze clock alert',
    async () => renderClockState(await window.petAPI.snoozeClockAlert(id, 5)),
    { userMessage: '稍後提醒沒有設好……' },
  );
});

clockAlertDismiss.addEventListener('click', () => {
  const id = clockAlertDismiss.dataset.alertId;
  if (!id) return;
  void rendererAsyncGuard.run(
    'dismiss clock alert',
    async () => renderClockState(await window.petAPI.dismissClockAlert(id)),
    { userMessage: '提醒沒有關掉……' },
  );
});

if (isSceneSurface || isCombinedSurface) setInterval(updateClockCountdown, 1000);

pet.addEventListener('mousedown', (event) => {
  if (event.button !== 0) return;
  dragging = true;
  movedDuringDrag = false;
  dragDistance = 0;
  moveHistory = [];
  event.preventDefault();
});

pet.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  dragging = false;
  movedDuringDrag = false;
  pet.classList.remove('dragging');
  window.petAPI.showContextMenu();
});

pet.addEventListener('click', () => {
  if (movedDuringDrag) return;

  // If the fish just asked to chat, a click takes it up on the offer rather
  // than punching it.
  if (chatInviteIntent?.consume()) {
    clearTimeout(bubbleTimer);
    hideBubble();
    clearMoodExpression();
    window.petAPI.openChat();
    return;
  }

  window.petAPI.setPaused(true);
  clearTimeout(bumpTimer);
  pet.classList.remove('hit', 'bump');
  void pet.offsetWidth;
  pet.classList.add('hit');

  window.petAPI.petClicked();

  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => {
    pet.classList.remove('hit');
    window.petAPI.setPaused(false);
  }, 500);
});

document.addEventListener('mousemove', (event) => {
  if (dragging) {
    if (event.movementX !== 0 || event.movementY !== 0) {
      dragDistance += Math.hypot(event.movementX, event.movementY);

      if (!movedDuringDrag) {
        if (dragDistance < DRAG_THRESHOLD_PX) {
          // Still within click tolerance - don't move the window yet.
          return;
        }
        movedDuringDrag = true;
        clearTimeout(hitTimer);
        pet.classList.remove('hit');
        window.petAPI.setPaused(false);
        pet.classList.add('dragging');
        window.petAPI.dragStart();
      }

      window.petAPI.dragMove(event.movementX, event.movementY);

      const now = performance.now();
      moveHistory.push({ t: now, dx: event.movementX, dy: event.movementY });
      const cutoff = now - VELOCITY_WINDOW_MS;
      while (moveHistory.length && moveHistory[0].t < cutoff) {
        moveHistory.shift();
      }
    }
    return;
  }

  applyHoverAt(event.clientX, event.clientY);

  // While the cursor rests on the pet, back-and-forth motion reads as petting:
  // the pet blushes and says something. The blush is a local visual; the line
  // goes through the main process so it uses the phrase engine and language
  // pack like every other bit of speech.
  if (!isSceneSurface && isHoveringPet && event.movementX !== 0 && detectPetting(event.movementX)) {
    const streak = advancePettingStreak();
    triggerBlush(streak);
    window.petAPI.petStroked(streak);
  }
});

document.addEventListener('mouseup', () => {
  if (!dragging) return;
  dragging = false;
  pet.classList.remove('dragging');

  if (movedDuringDrag) {
    const releaseTime = performance.now();
    let velX = 0;
    let velY = 0;

    const lastSample = moveHistory[moveHistory.length - 1];
    const timeSinceLastMove = lastSample ? releaseTime - lastSample.t : Infinity;

    // moveHistory only gets pruned when a new mousemove comes in, so if the
    // hand slowed to a stop before releasing, no new samples arrived to
    // evict the old fast ones - the array would still show a "fast" release
    // even though nothing had moved in a while. STILL_THRESHOLD_MS catches
    // that: a real gap since the last movement means the hand had already
    // settled, so treat it as a deliberate, velocity-free place-down.
    if (timeSinceLastMove < STILL_THRESHOLD_MS) {
      const cutoff = releaseTime - VELOCITY_WINDOW_MS;
      const recent = moveHistory.filter((sample) => sample.t >= cutoff);
      if (recent.length >= 2) {
        const span = Math.max(recent[recent.length - 1].t - recent[0].t, 16);
        const sumDx = recent.reduce((total, sample) => total + sample.dx, 0);
        const sumDy = recent.reduce((total, sample) => total + sample.dy, 0);
        velX = sumDx / span;
        velY = sumDy / span;
      }
    }

    window.petAPI.dragEnd(velX, velY);
  }
});
