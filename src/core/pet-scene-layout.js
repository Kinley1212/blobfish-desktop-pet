(function exposePetSceneLayout(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.petSceneLayout = api;
}(typeof globalThis === 'object' ? globalThis : this, () => {
  'use strict';

  const DEFAULT_MAXIMUM_SCENE_SIZE = Object.freeze({ width: 800, height: 600 });
  const DEFAULT_CANVAS_INSET = 8;
  const DEFAULT_GAP = 6;
  const DEFAULT_RETENTION_MARGIN = 176;
  const SEARCH_STEP = 8;

  function finite(value, label) {
    const number = Number(value);
    if (!Number.isFinite(number)) throw new TypeError(`${label} must be finite`);
    return number;
  }

  function normalizeRect(value, label = 'rect') {
    const rect = {
      x: finite(value?.x, `${label}.x`),
      y: finite(value?.y, `${label}.y`),
      width: finite(value?.width, `${label}.width`),
      height: finite(value?.height, `${label}.height`),
    };
    if (rect.width <= 0 || rect.height <= 0) throw new RangeError(`${label} must have positive dimensions`);
    return rect;
  }

  function normalizeSize(value, label = 'size') {
    if (value === null || value === undefined) return null;
    const size = {
      width: finite(value.width, `${label}.width`),
      height: finite(value.height, `${label}.height`),
    };
    if (size.width <= 0 || size.height <= 0) throw new RangeError(`${label} must have positive dimensions`);
    return size;
  }

  function right(rect) { return rect.x + rect.width; }
  function bottom(rect) { return rect.y + rect.height; }
  function center(rect) { return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; }

  function unionRects(...values) {
    const rects = values.flat().filter(Boolean).map((value, index) => normalizeRect(value, `rects[${index}]`));
    if (rects.length === 0) throw new RangeError('at least one rect is required');
    const minX = Math.min(...rects.map((rect) => rect.x));
    const minY = Math.min(...rects.map((rect) => rect.y));
    const maxX = Math.max(...rects.map(right));
    const maxY = Math.max(...rects.map(bottom));
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  function parseSvgViewBox(svgText) {
    const match = String(svgText || '').match(/<svg\b[^>]*\bviewBox\s*=\s*["']([^"']+)["']/i);
    if (!match) throw new Error('character SVG requires a viewBox');
    const values = match[1].trim().split(/[\s,]+/).map(Number);
    if (values.length !== 4 || !values.every(Number.isFinite)) {
      throw new Error('character SVG viewBox is invalid');
    }
    return normalizeRect({ x: values[0], y: values[1], width: values[2], height: values[3] }, 'viewBox');
  }

  // Clock tuning is authored in character viewBox units and is centred on the
  // character rather than on its old hand slot. Convert that exact transform
  // into screen pixels so Windows can draw the prop in the larger scene window
  // without changing the compact pet window used by drag/boundary physics.
  function calculateClockPropRect(input) {
    const character = normalizeRect(input?.characterBounds, 'characterBounds');
    const viewBox = normalizeRect(input?.viewBox, 'viewBox');
    const slotScale = finite(input?.slotScale, 'slotScale');
    const size = finite(input?.tuning?.size ?? 1, 'tuning.size');
    const offsetX = finite(input?.tuning?.offsetX ?? 0, 'tuning.offsetX');
    const offsetY = finite(input?.tuning?.offsetY ?? 0, 'tuning.offsetY');
    const direction = Number(input?.direction) < 0 ? -1 : 1;
    if (slotScale <= 0 || size <= 0) throw new RangeError('clock scale must be positive');

    const sourceWidth = 100;
    const sourceHeight = 100;
    const viewportScale = Math.min(character.width / viewBox.width, character.height / viewBox.height);
    const viewportPaddingX = (character.width - viewBox.width * viewportScale) / 2;
    const viewportPaddingY = (character.height - viewBox.height * viewportScale) / 2;
    const artScale = slotScale * size;
    // The clock used to be part of the character SVG, so flipping the whole
    // character mirrored its authored horizontal tuning around the character
    // centre. Preserve that spatial contract after moving it to the scene.
    const centerX = viewBox.x + viewBox.width / 2 + offsetX * direction;
    const centerY = viewBox.y + viewBox.height / 2 + offsetY;
    return {
      x: character.x + viewportPaddingX + (centerX - viewBox.x - sourceWidth * artScale / 2) * viewportScale,
      y: character.y + viewportPaddingY + (centerY - viewBox.y - sourceHeight * artScale / 2) * viewportScale,
      width: sourceWidth * artScale * viewportScale,
      height: sourceHeight * artScale * viewportScale,
    };
  }

  function intersectionArea(left, rightRect) {
    const width = Math.max(0, Math.min(right(left), right(rightRect)) - Math.max(left.x, rightRect.x));
    const height = Math.max(0, Math.min(bottom(left), bottom(rightRect)) - Math.max(left.y, rightRect.y));
    return width * height;
  }

  function squaredDistanceToRect(point, rect) {
    const dx = point.x < rect.x ? rect.x - point.x : (point.x > right(rect) ? point.x - right(rect) : 0);
    const dy = point.y < rect.y ? rect.y - point.y : (point.y > bottom(rect) ? point.y - bottom(rect) : 0);
    return dx * dx + dy * dy;
  }

  function selectWorkArea(anchor, workAreas) {
    const normalized = workAreas.map((area, index) => ({ area: normalizeRect(area, `workAreas[${index}]`), index }));
    if (normalized.length === 0) throw new RangeError('at least one work area is required');
    const anchorCenter = center(anchor);
    return normalized.reduce((best, candidate) => {
      const area = intersectionArea(anchor, candidate.area);
      const distance = squaredDistanceToRect(anchorCenter, candidate.area);
      if (area > best.intersection || (area === best.intersection && distance < best.distance)) {
        return { ...candidate, intersection: area, distance };
      }
      return best;
    }, {
      ...normalized[0],
      intersection: intersectionArea(anchor, normalized[0].area),
      distance: squaredDistanceToRect(anchorCenter, normalized[0].area),
    }).area;
  }

  function rectInside(inner, outer, inset = 0) {
    return inner.x >= outer.x + inset
      && inner.y >= outer.y + inset
      && right(inner) <= right(outer) - inset
      && bottom(inner) <= bottom(outer) - inset;
  }

  function sameRect(left, rightRect, tolerance = 0.5) {
    return Boolean(left && rightRect)
      && Math.abs(left.x - rightRect.x) <= tolerance
      && Math.abs(left.y - rightRect.y) <= tolerance
      && Math.abs(left.width - rightRect.width) <= tolerance
      && Math.abs(left.height - rightRect.height) <= tolerance;
  }

  function calculateSceneFrame(anchorValue, workAreaValues, options = {}) {
    const anchor = normalizeRect(anchorValue, 'anchor');
    const workAreas = workAreaValues.map((area, index) => normalizeRect(area, `workAreas[${index}]`));
    const workArea = selectWorkArea(anchor, workAreas);
    const maximum = normalizeSize(options.maximumSize || DEFAULT_MAXIMUM_SCENE_SIZE, 'maximumSize');
    const width = Math.min(maximum.width, workArea.width);
    const height = Math.min(maximum.height, workArea.height);
    const desired = {
      x: center(anchor).x - width / 2,
      y: center(anchor).y - height / 2,
      width,
      height,
    };
    const ideal = {
      x: Math.min(Math.max(desired.x, workArea.x), right(workArea) - width),
      y: Math.min(Math.max(desired.y, workArea.y), bottom(workArea) - height),
      width,
      height,
    };

    if (options.previousFrame) {
      const previous = normalizeRect(options.previousFrame, 'previousFrame');
      const requestedMargin = Number.isFinite(Number(options.retentionMargin))
        ? Math.max(0, Number(options.retentionMargin))
        : DEFAULT_RETENTION_MARGIN;
      const maximumHorizontalMargin = Math.max(0, (previous.width - anchor.width) / 2);
      const maximumVerticalMargin = Math.max(0, (previous.height - anchor.height) / 2);
      const retentionMargin = Math.min(requestedMargin, maximumHorizontalMargin, maximumVerticalMargin);
      if (
        sameRect({ x: 0, y: 0, width: previous.width, height: previous.height }, { x: 0, y: 0, width, height })
        && rectInside(previous, workArea)
        && rectInside(anchor, previous, retentionMargin)
      ) {
        return previous;
      }
    }
    return ideal;
  }

  function clampRect(rect, container) {
    if (rect.width > container.width || rect.height > container.height) {
      throw new RangeError('scene element cannot fit inside the canvas');
    }
    return {
      x: Math.min(Math.max(rect.x, container.x), right(container) - rect.width),
      y: Math.min(Math.max(rect.y, container.y), bottom(container) - rect.height),
      width: rect.width,
      height: rect.height,
    };
  }

  function clampRectToContainer(rectValue, containerValue, inset = 0) {
    const rect = normalizeRect(rectValue, 'rect');
    const container = normalizeRect(containerValue, 'container');
    const safeInset = finite(inset, 'inset');
    if (safeInset < 0 || container.width <= safeInset * 2 || container.height <= safeInset * 2) {
      throw new RangeError('container inset is invalid');
    }
    return clampRect(rect, {
      x: container.x + safeInset,
      y: container.y + safeInset,
      width: container.width - safeInset * 2,
      height: container.height - safeInset * 2,
    });
  }

  function overlaps(left, rightRect, gap = 0) {
    return left.x < right(rightRect) + gap
      && right(left) > rightRect.x - gap
      && left.y < bottom(rightRect) + gap
      && bottom(left) > rightRect.y - gap;
  }

  function verticalCandidates(size, anchor, gap) {
    const centeredX = center(anchor).x - size.width / 2;
    const centeredY = center(anchor).y - size.height / 2;
    return [
      { x: centeredX, y: anchor.y - gap - size.height, ...size },
      { x: centeredX, y: bottom(anchor) + gap, ...size },
      { x: right(anchor) + gap, y: centeredY, ...size },
      { x: anchor.x - gap - size.width, y: centeredY, ...size },
      { x: right(anchor) + gap, y: anchor.y - gap - size.height, ...size },
      { x: anchor.x - gap - size.width, y: anchor.y - gap - size.height, ...size },
      { x: right(anchor) + gap, y: bottom(anchor) + gap, ...size },
      { x: anchor.x - gap - size.width, y: bottom(anchor) + gap, ...size },
    ];
  }

  function performanceCandidates(size, anchor, side, verticalPosition, distance, gap) {
    const position = Math.min(1, Math.max(0, Number(verticalPosition) || 0));
    const requestedDistance = Number.isFinite(Number(distance)) ? Math.max(0, Number(distance)) : gap;
    const y = anchor.y + (anchor.height - size.height) * position;
    const leftRect = { x: anchor.x - requestedDistance - size.width, y, ...size };
    const rightRect = { x: right(anchor) + requestedDistance, y, ...size };
    return [
      side === 'right' ? rightRect : leftRect,
      side === 'right' ? leftRect : rightRect,
      ...verticalCandidates(size, anchor, gap),
    ];
  }

  function rectKey(rect) {
    return `${rect.x.toFixed(3)}:${rect.y.toFixed(3)}:${rect.width.toFixed(3)}:${rect.height.toFixed(3)}`;
  }

  function canPlace(rect, occupied, gap) {
    return occupied.every((other) => !overlaps(rect, other, gap));
  }

  function placementScore(rect, anchor) {
    const left = center(rect);
    const rightCenter = center(anchor);
    const dx = left.x - rightCenter.x;
    const dy = left.y - rightCenter.y;
    return dx * dx + dy * dy;
  }

  function place(size, anchor, container, occupied, preferred, gap) {
    const seen = new Set();
    const candidates = [];
    for (const candidate of preferred) {
      const clamped = clampRect(candidate, container);
      const key = rectKey(clamped);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(clamped);
      if (canPlace(clamped, occupied, gap)) return clamped;
    }

    let best = null;
    let bestScore = Number.POSITIVE_INFINITY;
    const lastX = right(container) - size.width;
    const lastY = bottom(container) - size.height;
    const xValues = [];
    const yValues = [];
    for (let x = container.x; x <= lastX; x += SEARCH_STEP) xValues.push(Math.min(x, lastX));
    for (let y = container.y; y <= lastY; y += SEARCH_STEP) yValues.push(Math.min(y, lastY));
    if (xValues[xValues.length - 1] !== lastX) xValues.push(lastX);
    if (yValues[yValues.length - 1] !== lastY) yValues.push(lastY);

    for (const y of yValues) {
      for (const x of xValues) {
        const candidate = { x, y, ...size };
        if (!canPlace(candidate, occupied, gap)) continue;
        const score = placementScore(candidate, anchor);
        if (score < bestScore) {
          best = candidate;
          bestScore = score;
        }
      }
    }
    if (best) return best;

    // A canvas smaller than the combined active scene is physically
    // unsatisfiable. Preserve visibility as the final invariant; callers can
    // detect the collision in tests/diagnostics instead of clipping offscreen.
    return candidates[0] || clampRect({ x: anchor.x, y: anchor.y, ...size }, container);
  }

  function layoutPetScene(input) {
    const canvas = normalizeRect(input?.canvas, 'canvas');
    const character = normalizeRect(input?.characterBounds, 'characterBounds');
    const inset = Number.isFinite(Number(input.canvasInset))
      ? Math.max(0, Number(input.canvasInset))
      : DEFAULT_CANVAS_INSET;
    const gap = Number.isFinite(Number(input.gap)) ? Math.max(0, Number(input.gap)) : DEFAULT_GAP;
    const container = {
      x: canvas.x + inset,
      y: canvas.y + inset,
      width: canvas.width - inset * 2,
      height: canvas.height - inset * 2,
    };
    if (container.width <= 0 || container.height <= 0) throw new RangeError('scene canvas is too small');

    const clockPropRect = input.clockPropRect
      ? normalizeRect(input.clockPropRect, 'clockPropRect')
      : null;
    const occupied = clockPropRect ? [character, clockPropRect] : [character];
    const result = { clockPropRect };
    const entries = [
      ['timerRect', normalizeSize(input.timerSize, 'timerSize')],
      ['clockAlertRect', normalizeSize(input.clockAlertSize, 'clockAlertSize')],
      ['taskRect', normalizeSize(input.taskSize, 'taskSize')],
      ['speechRect', normalizeSize(input.speechSize, 'speechSize')],
      ['completionRect', normalizeSize(input.completionSize, 'completionSize')],
    ];
    for (const [key, size] of entries) {
      if (!size) {
        result[key] = null;
        continue;
      }
      const rect = place(size, character, container, occupied, verticalCandidates(size, character, gap), gap);
      result[key] = rect;
      occupied.push(rect);
    }

    const performanceSize = normalizeSize(input.performanceSize, 'performanceSize');
    if (performanceSize) {
      result.performanceRect = place(
        performanceSize,
        character,
        container,
        occupied,
        performanceCandidates(
          performanceSize,
          character,
          input.performanceSide,
          input.performanceVerticalPosition,
          input.performanceDistance,
          gap,
        ),
        gap,
      );
      occupied.push(result.performanceRect);
    } else {
      result.performanceRect = null;
    }

    return Object.freeze(result);
  }

  return Object.freeze({
    DEFAULT_CANVAS_INSET,
    DEFAULT_GAP,
    DEFAULT_MAXIMUM_SCENE_SIZE,
    DEFAULT_RETENTION_MARGIN,
    calculateClockPropRect,
    calculateSceneFrame,
    clampRectToContainer,
    intersectionArea,
    layoutPetScene,
    overlaps,
    rectInside,
    selectWorkArea,
    parseSvgViewBox,
    unionRects,
  });
}));
