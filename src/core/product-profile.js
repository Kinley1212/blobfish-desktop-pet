const WINDOWS_LOCAL_EXCLUDED_PATHS = Object.freeze([
  'src/dialogue.html',
  'src/dialogue.js',
  'src/dialogue-preload.js',
  'src/styles/dialogue.css',
  'src/core/dialogue-loader.js',
  'src/core/dialogue-model.js',
  'src/core/mini-games.js',
  'src/packs/dialogues',
]);

function createProductProfile(platform = process.platform) {
  const windowsLocal = platform === 'win32';
  return Object.freeze({
    id: windowsLocal ? 'windows-local' : 'legacy-electron',
    features: Object.freeze({
      petDialogue: !windowsLocal,
      fishMessenger: false,
      visits: false,
      taskStatusInContextMenu: !windowsLocal,
    }),
    excludedPaths: windowsLocal ? WINDOWS_LOCAL_EXCLUDED_PATHS : Object.freeze([]),
  });
}

module.exports = {
  WINDOWS_LOCAL_EXCLUDED_PATHS,
  createProductProfile,
};
