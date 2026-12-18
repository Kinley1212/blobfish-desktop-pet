const test = require('node:test');
const assert = require('node:assert/strict');
const {
  playTaskSoundFile,
  windowsSoundId,
  windowsSoundScript,
} = require('../src/core/sound-player');
const { taskCompleteSoundPath } = require('../src/core/sound-catalog');

test('plays macOS task sounds through afplay', () => {
  const calls = [];
  const result = playTaskSoundFile('/System/Library/Sounds/Glass.aiff', {
    platform: 'darwin',
    execFile: (command, args, callback) => {
      calls.push({ command, args });
      callback(null);
    },
  });

  assert.equal(result, true);
  assert.deepEqual(calls, [
    { command: '/usr/bin/afplay', args: ['/System/Library/Sounds/Glass.aiff'] },
  ]);
});

test('falls back to a system beep when afplay fails', () => {
  let beepCount = 0;
  const errors = [];
  const playbackError = new Error('AudioQueueStart failed');
  const result = playTaskSoundFile('/System/Library/Sounds/Glass.aiff', {
    platform: 'darwin',
    execFile: (command, args, callback) => callback(playbackError),
    beep: () => {
      beepCount += 1;
    },
    onError: (error) => errors.push(error),
  });

  assert.equal(result, true);
  assert.equal(beepCount, 1);
  assert.deepEqual(errors, [playbackError]);
});

test('plays a recognizable built-in Windows sound without bundling audio', () => {
  const calls = [];
  let beepCount = 0;
  const sound = taskCompleteSoundPath('Glass', { platform: 'win32' });
  const result = playTaskSoundFile(sound, {
    platform: 'win32',
    execFile: (command, args, options, callback) => {
      calls.push({ command, args, options });
      callback(null);
    },
    beep: () => {
      beepCount += 1;
    },
  });

  assert.equal(result, true);
  assert.equal(beepCount, 0);
  assert.equal(windowsSoundId(sound), 'Glass');
  assert.equal(calls[0].command, 'powershell.exe');
  assert.deepEqual(calls[0].args.slice(0, 3), ['-NoLogo', '-NoProfile', '-NonInteractive']);
  assert.match(calls[0].args.at(-1), /Windows Notify\.wav/);
  assert.equal(calls[0].options.windowsHide, true);
});

test('each Windows sound id resolves through a fixed, injection-safe adapter', () => {
  const sound = taskCompleteSoundPath('Funk', 'win32');
  assert.equal(sound, 'blobfish-windows-sound:Funk');
  assert.match(windowsSoundScript('Funk'), /Windows Foreground\.wav/);
  assert.equal(windowsSoundId('blobfish-windows-sound:Glass;Remove-Item'), null);
  assert.equal(windowsSoundScript('unknown'), null);
});

test('falls back to Electron beep when Windows system playback fails', () => {
  const playbackError = new Error('PowerShell unavailable');
  const errors = [];
  let beepCount = 0;
  const result = playTaskSoundFile(taskCompleteSoundPath('Ping', 'win32'), {
    platform: 'win32',
    execFile: (_command, _args, _options, callback) => callback(playbackError),
    beep: () => { beepCount += 1; },
    onError: (error) => errors.push(error),
  });
  assert.equal(result, true);
  assert.equal(beepCount, 1);
  assert.deepEqual(errors, [playbackError]);
});

test('uses a system beep for unsupported platform sound descriptors', () => {
  let beepCount = 0;
  assert.equal(playTaskSoundFile('/unused/sound.aiff', {
    platform: 'win32',
    beep: () => { beepCount += 1; },
  }), true);
  assert.equal(beepCount, 1);
});

test('does not play without a sound path', () => {
  const result = playTaskSoundFile(null, {
    platform: 'darwin',
    execFile: () => {
      throw new Error('should not play');
    },
  });

  assert.equal(result, false);
});
