const path = require('path');

// Single source of truth for the task-completion sound options, shared by the
// main process (to resolve which file to play), the config validator (to
// reject unknown ids), and the settings UI (to render the dropdown). Every id
// maps to a built-in macOS system sound in /System/Library/Sounds, so nothing
// needs to be bundled.
const SYSTEM_SOUNDS_DIR = '/System/Library/Sounds';
const WINDOWS_SYSTEM_SOUND_SCHEME = 'blobfish-windows-sound:';

const TASK_COMPLETE_SOUNDS = Object.freeze([
  Object.freeze({ id: 'Glass', label: '玻璃叮（清脆）' }),
  Object.freeze({ id: 'Ping', label: 'Ping（清亮）' }),
  Object.freeze({ id: 'Hero', label: 'Hero（英雄感）' }),
  Object.freeze({ id: 'Submarine', label: '潜水艇（低沉）' }),
  Object.freeze({ id: 'Tink', label: 'Tink（轻响）' }),
  Object.freeze({ id: 'Pop', label: 'Pop（气泡）' }),
  Object.freeze({ id: 'Purr', label: 'Purr（呼噜）' }),
  Object.freeze({ id: 'Bottle', label: 'Bottle（瓶盖）' }),
  Object.freeze({ id: 'Funk', label: 'Funk（放克）' }),
]);

const DEFAULT_TASK_COMPLETE_SOUND_ID = 'Glass';
const DEFAULT_NEEDS_INPUT_SOUND_ID = 'Ping';

function isValidTaskCompleteSoundId(id) {
  return TASK_COMPLETE_SOUNDS.some((sound) => sound.id === id);
}

// Returns the absolute path to the sound file for an id, or null if the id
// isn't in the catalog (caller decides how to fall back).
function taskCompleteSoundPath(id, options = {}) {
  if (!isValidTaskCompleteSoundId(id)) return null;
  const platform = typeof options === 'string' ? options : (options.platform || process.platform);
  if (platform === 'win32') return `${WINDOWS_SYSTEM_SOUND_SCHEME}${id}`;
  return path.join(SYSTEM_SOUNDS_DIR, `${id}.aiff`);
}

module.exports = {
  SYSTEM_SOUNDS_DIR,
  WINDOWS_SYSTEM_SOUND_SCHEME,
  TASK_COMPLETE_SOUNDS,
  DEFAULT_NEEDS_INPUT_SOUND_ID,
  DEFAULT_TASK_COMPLETE_SOUND_ID,
  isValidTaskCompleteSoundId,
  taskCompleteSoundPath,
};
