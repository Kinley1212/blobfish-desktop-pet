const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const mainSource = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');
const preloadSource = fs.readFileSync(path.join(root, 'src', 'preload.js'), 'utf8');
const rendererSource = fs.readFileSync(path.join(root, 'src', 'renderer.js'), 'utf8');
const stylesSource = fs.readFileSync(path.join(root, 'src', 'styles', 'app.css'), 'utf8');

test('Windows splits pet physics from a transparent scene overlay', () => {
  assert.match(mainSource, /function createSceneWindow\(\)/);
  assert.match(mainSource, /surface: 'pet'/);
  assert.match(mainSource, /surface: 'scene'/);
  assert.match(mainSource, /transparent: true,[\s\S]*?skipTaskbar: true/);
  const sceneWindowSource = mainSource.slice(
    mainSource.indexOf('function createSceneWindow()'),
    mainSource.indexOf('function hasRingingClockAlert'),
  );
  assert.match(sceneWindowSource, /setIgnoreMouseEvents\(true\)/);
  assert.doesNotMatch(sceneWindowSource, /forward:/);
  assert.match(mainSource, /function applyProjectedPetPlacement[\s\S]*?syncSceneOverlay\(\)/);
});

test('the tuned clock prop is rendered by the scene and mirrors character direction', () => {
  assert.match(mainSource, /calculateClockPropRect\(\{[\s\S]*?direction: visualDirection/);
  assert.match(mainSource, /clockPropBounds: clockProp \?/);
  assert.match(rendererSource, /function renderClockProp\(\)/);
  assert.match(rendererSource, /clockPropRect: alarmPropVisible \? sceneLayoutState\.clockPropBounds : null/);
  assert.match(rendererSource, /clockProp\.style\.setProperty\('--dir', normalized\)/);
  assert.match(stylesSource, /#clock-prop[\s\S]*?transform: scaleX\(var\(--dir\)\)/);
  assert.match(stylesSource, /#clock-prop\.alarm-clock-entering \.alarm-clock-shaker/);
  assert.match(stylesSource, /body\.clock-alarm-ringing #clock-prop \.alarm-clock-shaker/);
});

test('clock alert buttons live in a compact interactive window instead of hover-unlocking the scene', () => {
  const alertWindowSource = mainSource.slice(
    mainSource.indexOf('function createClockAlertWindow()'),
    mainSource.indexOf('function createWindow()'),
  );
  assert.match(alertWindowSource, /surface: 'alert'/);
  assert.match(alertWindowSource, /width: Math\.min\(304, workArea\.width\)/);
  assert.doesNotMatch(alertWindowSource, /setIgnoreMouseEvents/);
  assert.match(alertWindowSource, /on\('close'[\s\S]*?event\.preventDefault\(\)/);
  assert.match(preloadSource, /reportSceneAlertBounds:[\s\S]*?'scene-alert-bounds'/);
  assert.match(mainSource, /ipcMain\.on\('scene-alert-bounds'[\s\S]*?!== sceneWin\) return;/);
  assert.match(mainSource, /function syncClockAlertWindowVisibility[\s\S]*?showInactive\(\)/);
  const hoverSource = rendererSource.slice(
    rendererSource.indexOf('function applyHoverAt'),
    rendererSource.indexOf('window.petAPI.onDirection'),
  );
  assert.match(hoverSource, /if \(isSceneSurface \|\| isAlertSurface\) return;/);
  assert.match(hoverSource, /const hoverTarget = isPetSurface \? '#pet' : '#pet, #clock-alert';/);
  assert.match(stylesSource, /html\[data-pet-surface="scene"\] #clock-alert[\s\S]*?pointer-events: none !important;/);
  assert.match(stylesSource, /html\[data-pet-surface="alert"\] #clock-alert\[data-visible="true"\]/);
});

test('the compact Windows pet uses a main-process hover probe and tears it down', () => {
  assert.match(mainSource, /function startPetHoverProbe\(\)[\s\S]*?setInterval\(syncHoverState, 80\)/);
  assert.match(mainSource, /did-finish-load'[\s\S]*?startPetHoverProbe\(\)/);
  assert.match(mainSource, /function stopPetMotionTimers\(\)[\s\S]*?clearInterval\(petHoverProbeTimer\)/);
  assert.match(rendererSource, /if \(isSceneSurface \|\| isCombinedSurface\) setInterval\(updateClockCountdown, 1000\);/);
});

test('scene layout IPC and rendering cover every satellite without moving the pet window', () => {
  assert.match(preloadSource, /onSceneLayout:[\s\S]*?'scene-layout'/);
  assert.match(mainSource, /sendToScene\('scene-layout'/);
  assert.match(rendererSource, /layoutPetScene\(\{/);
  for (const property of [
    'timerSize',
    'clockAlertSize',
    'taskSize',
    'speechSize',
    'completionSize',
    'performanceSize',
  ]) {
    assert.match(rendererSource, new RegExp(`${property}:`));
  }
  assert.match(stylesSource, /html\[data-pet-surface="pet"\][\s\S]*?#performance-panel[\s\S]*?display: none !important;/);
  assert.match(stylesSource, /html\[data-pet-surface="scene"\] #pet[\s\S]*?visibility: hidden;/);
});

test('ringing hides tasks only in the legacy combined renderer, not in the Windows scene', () => {
  assert.match(
    stylesSource,
    /html\[data-pet-surface="combined"\] body\.has-clock-alert #task-bubble/,
  );
  assert.doesNotMatch(
    stylesSource,
    /html\[data-pet-surface="scene"\] body\.has-clock-alert #task-bubble/,
  );
});

test('performance and timer completion parity are rendered on both surfaces', () => {
  assert.match(rendererSource, /sample\.appCpuPercent/);
  assert.match(rendererSource, /sample\.appMemoryPercent/);
  assert.match(mainSource, /emitPetEffect\(\{ type: 'clock-completed' \}\)/);
  assert.match(rendererSource, /effect\.type !== 'task-completed' && effect\.type !== 'clock-completed'/);
});
