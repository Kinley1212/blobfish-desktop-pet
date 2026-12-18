const assert = require('node:assert/strict');
const test = require('node:test');

const {
  calculateClockPropRect,
  calculateSceneFrame,
  clampRectToContainer,
  layoutPetScene,
  overlaps,
  parseSvgViewBox,
  rectInside,
  unionRects,
} = require('../src/core/pet-scene-layout');

function activeRects(layout) {
  return Object.entries(layout)
    .filter(([key, rect]) => key !== 'clockPropRect' && rect)
    .map(([, rect]) => rect);
}

function assertCollisionFree(layout, characterBounds, canvas) {
  const container = {
    x: canvas.x + 8,
    y: canvas.y + 8,
    width: canvas.width - 16,
    height: canvas.height - 16,
  };
  const rects = activeRects(layout);
  const occupied = [characterBounds, layout.clockPropRect].filter(Boolean);
  if (layout.clockPropRect) {
    assert.equal(rectInside(layout.clockPropRect, container), true, 'clock prop must remain inside the canvas');
  }
  for (const rect of rects) {
    assert.equal(rectInside(rect, container), true, `scene rect must remain inside the canvas: ${JSON.stringify(rect)}`);
    for (const fixedRect of occupied) {
      assert.equal(overlaps(rect, fixedRect, 6), false, `scene rect must not cover occupied art: ${JSON.stringify(rect)}`);
    }
  }
  for (let left = 0; left < rects.length; left += 1) {
    for (let right = left + 1; right < rects.length; right += 1) {
      assert.equal(
        overlaps(rects[left], rects[right], 6),
        false,
        `scene rects must not overlap: ${JSON.stringify(rects[left])} / ${JSON.stringify(rects[right])}`,
      );
    }
  }
}

test('scene frame follows the work area containing the pet and remains screen-clamped', () => {
  const frame = calculateSceneFrame(
    { x: 1840, y: 720, width: 118, height: 98 },
    [
      { x: 0, y: 0, width: 1440, height: 900 },
      { x: 1440, y: 120, width: 1920, height: 1080 },
    ],
  );

  assert.deepEqual(frame, { x: 1499, y: 469, width: 800, height: 600 });
  assert.equal(rectInside(frame, { x: 1440, y: 120, width: 1920, height: 1080 }), true);
});

test('scene frame retains a stable native window while the pet stays inside its safe interior', () => {
  const previousFrame = { x: 400, y: 200, width: 800, height: 600 };
  const frame = calculateSceneFrame(
    { x: 720, y: 450, width: 120, height: 90 },
    [{ x: 0, y: 0, width: 1920, height: 1040 }],
    { previousFrame },
  );

  assert.deepEqual(frame, previousFrame);
});

test('all ordinary scene elements remain visible and collision-free together', () => {
  const canvas = { x: 0, y: 0, width: 800, height: 600 };
  const characterBounds = { x: 341, y: 251, width: 118, height: 98 };
  const layout = layoutPetScene({
    canvas,
    characterBounds,
    timerSize: { width: 78, height: 43 },
    clockAlertSize: { width: 276, height: 70 },
    taskSize: { width: 312, height: 62 },
    speechSize: { width: 260, height: 58 },
    completionSize: { width: 32, height: 32 },
    performanceSize: { width: 132, height: 48 },
    performanceSide: 'left',
    performanceVerticalPosition: 0.5,
    performanceDistance: 6,
  });

  assertCollisionFree(layout, characterBounds, canvas);
  assert.ok(layout.timerRect);
  assert.ok(layout.clockAlertRect);
  assert.ok(layout.taskRect);
  assert.ok(layout.speechRect);
  assert.ok(layout.completionRect);
  assert.ok(layout.performanceRect);
});

test('edge placement does not clip or collapse task, alarm, speech and performance cards', () => {
  const canvas = { x: 0, y: 0, width: 800, height: 600 };
  for (const characterBounds of [
    { x: 8, y: 8, width: 177, height: 147 },
    { x: 615, y: 445, width: 177, height: 147 },
  ]) {
    const layout = layoutPetScene({
      canvas,
      characterBounds,
      timerSize: { width: 78, height: 43 },
      clockAlertSize: { width: 276, height: 70 },
      taskSize: { width: 312, height: 62 },
      speechSize: { width: 260, height: 72 },
      completionSize: { width: 32, height: 32 },
      performanceSize: { width: 132, height: 48 },
      performanceSide: 'right',
      performanceVerticalPosition: 1,
      performanceDistance: 28,
    });
    assertCollisionFree(layout, characterBounds, canvas);
  }
});

test('performance preference is honored when the requested side has room', () => {
  const characterBounds = { x: 341, y: 251, width: 118, height: 98 };
  const layout = layoutPetScene({
    canvas: { x: 0, y: 0, width: 800, height: 600 },
    characterBounds,
    performanceSize: { width: 116, height: 44 },
    performanceSide: 'right',
    performanceVerticalPosition: 0.25,
    performanceDistance: 20,
  });

  assert.equal(layout.performanceRect.x, characterBounds.x + characterBounds.width + 20);
  assert.equal(layout.performanceRect.y, characterBounds.y + (characterBounds.height - 44) * 0.25);
});

test('clock tuning converts from character viewBox units without changing its fixed aspect ratio', () => {
  const viewBox = parseSvgViewBox('<svg viewBox="0 0 140 120"></svg>');
  const rect = calculateClockPropRect({
    characterBounds: { x: 100, y: 200, width: 105, height: 90 },
    viewBox,
    slotScale: 0.38,
    tuning: { size: 2, offsetX: 240, offsetY: -180 },
  });

  assert.deepEqual(rect, { x: 304, y: 81.5, width: 57, height: 57 });
  assert.equal(rect.width, rect.height);
  assert.deepEqual(
    unionRects({ x: 100, y: 200, width: 105, height: 90 }, rect),
    { x: 100, y: 81.5, width: 261, height: 208.5 },
  );

  const mirrored = calculateClockPropRect({
    characterBounds: { x: 100, y: 200, width: 105, height: 90 },
    viewBox,
    slotScale: 0.38,
    tuning: { size: 2, offsetX: 240, offsetY: -180 },
    direction: -1,
  });
  assert.deepEqual(mirrored, { x: -56, y: 81.5, width: 57, height: 57 });
  assert.equal(
    rect.x + rect.width / 2 - (100 + 105 / 2),
    -((mirrored.x + mirrored.width / 2) - (100 + 105 / 2)),
  );
});

test('clock prop is screen-clamped without resizing and reserves its tuned scene position', () => {
  const canvas = { x: 0, y: 0, width: 800, height: 600 };
  const characterBounds = { x: 8, y: 220, width: 105, height: 90 };
  const clockPropRect = clampRectToContainer(
    { x: -170, y: 150, width: 57, height: 57 },
    canvas,
    8,
  );
  assert.deepEqual(clockPropRect, { x: 8, y: 150, width: 57, height: 57 });

  const layout = layoutPetScene({
    canvas,
    characterBounds,
    clockPropRect,
    timerSize: { width: 78, height: 43 },
    clockAlertSize: { width: 276, height: 70 },
    taskSize: { width: 312, height: 62 },
    speechSize: { width: 276, height: 72 },
    performanceSize: { width: 132, height: 48 },
  });
  assert.deepEqual(layout.clockPropRect, clockPropRect);
  assertCollisionFree(layout, characterBounds, canvas);
});
