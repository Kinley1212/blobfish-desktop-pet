const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {
  WINDOWS_LOCAL_EXCLUDED_PATHS,
  createProductProfile,
} = require('../src/core/product-profile');

const root = path.join(__dirname, '..');

function loadPreloadApi(platform) {
  const source = fs.readFileSync(path.join(root, 'src', 'preload.js'), 'utf8');
  let exposed;
  const ipcRenderer = {
    invoke() {},
    on() {},
    send() {},
  };
  const contextBridge = {
    exposeInMainWorld(name, api) {
      assert.equal(name, 'petAPI');
      exposed = api;
    },
  };

  vm.runInNewContext(source, {
    Object,
    process: { platform },
    require(request) {
      if (request === 'electron') return { contextBridge, ipcRenderer };
      throw new Error(`Unexpected preload dependency: ${request}`);
    },
  }, { filename: 'preload.js' });

  return exposed;
}

test('win32 selects the local-only profile and names every removable dialogue asset', () => {
  const profile = createProductProfile('win32');

  assert.equal(profile.id, 'windows-local');
  assert.deepEqual(profile.features, {
    petDialogue: false,
    fishMessenger: false,
    visits: false,
    taskStatusInContextMenu: false,
  });
  assert.equal(profile.excludedPaths, WINDOWS_LOCAL_EXCLUDED_PATHS);
  assert.deepEqual([...WINDOWS_LOCAL_EXCLUDED_PATHS], [
    'src/dialogue.html',
    'src/dialogue.js',
    'src/dialogue-preload.js',
    'src/styles/dialogue.css',
    'src/core/dialogue-loader.js',
    'src/core/dialogue-model.js',
    'src/core/mini-games.js',
    'src/packs/dialogues',
  ]);
});

test('legacy Electron platforms retain the pet dialogue capability', () => {
  for (const platform of ['darwin', 'linux']) {
    const profile = createProductProfile(platform);
    assert.equal(profile.id, 'legacy-electron');
    assert.deepEqual(profile.features, {
      petDialogue: true,
      fishMessenger: false,
      visits: false,
      taskStatusInContextMenu: true,
    });
    assert.deepEqual(profile.excludedPaths, []);
  }
});

test('Windows preload does not expose any chat channel while legacy preload still does', () => {
  const windowsApi = loadPreloadApi('win32');
  const legacyApi = loadPreloadApi('darwin');
  const dialogueMethods = ['onDialogueReaction', 'onChatInvite', 'openChat'];

  assert.equal(Object.isFrozen(windowsApi), true);
  for (const method of dialogueMethods) {
    assert.equal(method in windowsApi, false, `${method} must not cross the Windows context bridge`);
    assert.equal(typeof legacyApi[method], 'function', `${method} must remain available to legacy Electron`);
  }
  assert.equal(typeof windowsApi.petClicked, 'function');
  assert.equal(typeof windowsApi.showContextMenu, 'function');
  const preloadSource = fs.readFileSync(path.join(root, 'src', 'preload.js'), 'utf8');
  assert.doesNotMatch(preloadSource, /require\(['"]\.\//, 'sandboxed preload cannot import local modules');
});

test('Windows main runtime can omit dialogue modules, packs and mini-games', () => {
  const mainSource = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');
  const loaderStart = mainSource.indexOf('function loadDialoguePackForLanguage(');
  const loaderEnd = mainSource.indexOf('\nlet dialoguePack', loaderStart);
  const loaderSource = mainSource.slice(loaderStart, loaderEnd);

  assert.ok(loaderStart >= 0 && loaderEnd > loaderStart);
  assert.match(loaderSource, /if \(!productProfile\.features\.petDialogue\) return null;/);
  assert.match(loaderSource, /require\('\.\/core\/dialogue-loader'\)/);
  assert.doesNotMatch(
    mainSource.slice(0, loaderStart),
    /require\('\.\/core\/dialogue-loader'\)/,
    'dialogue-loader must not be part of the unconditional Windows module graph',
  );
  assert.match(mainSource, /if \(productProfile\.features\.petDialogue\) \{\s*ipcMain\.on\('pet-open-chat'/);
  assert.match(
    mainSource,
    /productProfile\.features\.taskStatusInContextMenu[\s\S]*?formatProviderTaskSummary/,
    'Windows must be able to omit the task summary rows from its context menu',
  );
});
