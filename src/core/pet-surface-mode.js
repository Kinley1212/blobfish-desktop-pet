(function applyPetSurfaceMode(root) {
  'use strict';
  const params = new URLSearchParams(root.location?.search || '');
  const requested = params.get('surface');
  const surface = requested === 'pet' || requested === 'scene' || requested === 'alert'
    ? requested
    : 'combined';
  root.document.documentElement.dataset.petSurface = surface;
}(globalThis));
