const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'core', 'pet-surface-mode.js'),
  'utf8',
);

function resolveSurface(search) {
  const document = { documentElement: { dataset: {} } };
  vm.runInNewContext(source, {
    document,
    location: { search },
    URLSearchParams,
  });
  return document.documentElement.dataset.petSurface;
}

test('pet surface mode accepts the three split Windows surfaces', () => {
  assert.equal(resolveSurface('?surface=pet'), 'pet');
  assert.equal(resolveSurface('?surface=scene'), 'scene');
  assert.equal(resolveSurface('?surface=alert'), 'alert');
  assert.equal(resolveSurface('?surface=settings'), 'combined');
  assert.equal(resolveSurface(''), 'combined');
});
