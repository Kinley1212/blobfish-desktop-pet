const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ConfigStore, DEFAULT_CONFIG, validateConfig } = require('../src/core/config-store');

test('config store writes validated settings atomically and reloads them', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-config-'));
  try {
    const store = new ConfigStore(directory);
    const next = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    next.schedule.lunchTime = '12:30';
    next.schedule.workdays = [5, 1, 1, 3];
    next.greetings.workday.start = '06:45';
    next.greetings.workday.end = '10:30';
    next.language.idleMinMinutes = 20;
    next.language.idleMaxMinutes = 45;
    next.pet.scale = 1.25;
    next.pet.characterPackId = 'grass-buddy';
    next.pet.roamWhenTasks = false;
    next.pet.roamWhenNoTasks = true;
    next.pet.flipOnBounce = false;
    next.startup.launchAtLogin = true;
    next.performance.panelEnabled = true;
    next.performance.autoQuitEnabled = true;
    next.performance.memoryLimitMb = 1536;
    next.performance.panelSide = 'right';
    next.performance.panelVerticalPosition = 0.85;
    next.performance.panelDistance = 28;
    next.ui.locale = 'en';
    store.save(next);

    const reloaded = new ConfigStore(directory);
    assert.equal(reloaded.load().schedule.lunchTime, '12:30');
    assert.deepEqual(reloaded.get().schedule.workdays, [1, 3, 5]);
    assert.deepEqual(reloaded.get().greetings.workday, { enabled: true, start: '06:45', end: '10:30' });
    assert.equal(reloaded.get().pet.scale, 1.25);
    assert.equal(reloaded.get().pet.characterPackId, 'grass-buddy');
    assert.equal(reloaded.get().pet.roamWhenTasks, false);
    assert.equal(reloaded.get().pet.roamWhenNoTasks, true);
    assert.equal(reloaded.get().pet.flipOnBounce, false);
    assert.equal(reloaded.get().startup.launchAtLogin, true);
    assert.deepEqual(reloaded.get().performance, {
      panelEnabled: true,
      autoQuitEnabled: true,
      memoryLimitMb: 1536,
      panelSide: 'right',
      panelVerticalPosition: 0.85,
      panelDistance: 28,
    });
    assert.equal(reloaded.get().ui.locale, 'en');
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(reloaded.filePath).mode & 0o777, 0o600);
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('legacy stop-after-task setting migrates without losing user intent', () => {
  const legacy = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  delete legacy.pet.scale;
  delete legacy.pet.characterPackId;
  delete legacy.pet.roamWhenNoTasks;
  legacy.pet.stopWhenAllTasksComplete = true;
  delete legacy.startup;
  delete legacy.performance;
  delete legacy.greetings;
  delete legacy.ui;
  assert.deepEqual(validateConfig(legacy).pet, {
    characterPackId: 'blobfish',
    speed: 1.5,
    scale: 1,
    roamWhenTasks: true,
    roamWhenNoTasks: false,
    flipOnBounce: true,
    moveAxis: 'horizontal',
    customization: {},
    accessories: {},
  });
  assert.deepEqual(validateConfig(legacy).startup, { launchAtLogin: false });
  assert.deepEqual(validateConfig(legacy).performance, DEFAULT_CONFIG.performance);
  assert.deepEqual(validateConfig(legacy).greetings, DEFAULT_CONFIG.greetings);
  assert.deepEqual(validateConfig(legacy).ui, { locale: 'zh-CN' });
});

test('configs written before bounce and panel placement controls migrate to current defaults', () => {
  const legacy = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  delete legacy.pet.flipOnBounce;
  delete legacy.performance.panelSide;
  delete legacy.performance.panelVerticalPosition;
  delete legacy.performance.panelDistance;
  const result = validateConfig(legacy);
  assert.equal(result.pet.flipOnBounce, true);
  assert.equal(result.performance.panelSide, 'left');
  assert.equal(result.performance.panelVerticalPosition, 0.5);
  assert.equal(result.performance.panelDistance, 6);
});

test('interface locale is normalized without affecting the speech pack choice', () => {
  const english = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  english.ui.locale = 'en';
  english.language.packId = 'grass-buddy-en';
  assert.equal(validateConfig(english).ui.locale, 'en');
  assert.equal(validateConfig(english).language.packId, 'grass-buddy-en');

  const unsupported = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  unsupported.ui.locale = 'fr';
  assert.equal(validateConfig(unsupported).ui.locale, 'zh-CN');
});

test('agent sound settings round-trip, migrate and defend against bad input', () => {
  const { DEFAULT_NEEDS_INPUT_SOUND_ID, DEFAULT_TASK_COMPLETE_SOUND_ID } = require('../src/core/sound-catalog');

  // A valid custom choice survives validation unchanged.
  const custom = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  custom.sound = {
    needsInput: { enabled: true, soundId: 'Ping' },
    taskComplete: { enabled: false, soundId: 'Submarine' },
  };
  assert.deepEqual(validateConfig(custom).sound.needsInput, {
    enabled: true,
    soundId: 'Ping',
  });
  assert.deepEqual(validateConfig(custom).sound.taskComplete, {
    enabled: false,
    soundId: 'Submarine',
  });

  // A config saved before the sound feature existed migrates to defaults
  // instead of throwing.
  const legacy = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  delete legacy.sound;
  assert.deepEqual(validateConfig(legacy).sound.taskComplete, {
    enabled: true,
    soundId: DEFAULT_TASK_COMPLETE_SOUND_ID,
  });
  assert.deepEqual(validateConfig(legacy).sound.needsInput, {
    enabled: true,
    soundId: DEFAULT_NEEDS_INPUT_SOUND_ID,
  });

  // A config saved with the old single sound switch keeps that switch's
  // enabled state for the newly split needs-input cue.
  const oldSingleSwitch = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  oldSingleSwitch.sound = { taskComplete: { enabled: false, soundId: 'Submarine' } };
  assert.deepEqual(validateConfig(oldSingleSwitch).sound.needsInput, {
    enabled: false,
    soundId: DEFAULT_NEEDS_INPUT_SOUND_ID,
  });

  // An unknown sound id (e.g. removed in a later version) falls back to the
  // default rather than bricking the whole config load.
  const unknown = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  unknown.sound = {
    needsInput: { enabled: true, soundId: 'AlsoFake' },
    taskComplete: { enabled: true, soundId: 'NotARealSound' },
  };
  assert.equal(validateConfig(unknown).sound.taskComplete.soundId, DEFAULT_TASK_COMPLETE_SOUND_ID);
  assert.equal(validateConfig(unknown).sound.needsInput.soundId, DEFAULT_NEEDS_INPUT_SOUND_ID);
});

test('invalid config is rejected without weakening validation', () => {
  const invalid = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  invalid.schedule.offWorkTime = '25:99';
  assert.throws(() => validateConfig(invalid), /HH:MM/);

  invalid.schedule.offWorkTime = '19:00';
  invalid.language.idleMinMinutes = 50;
  invalid.language.idleMaxMinutes = 10;
  assert.throws(() => validateConfig(invalid), /cannot exceed/);

  invalid.language.idleMinMinutes = 10;
  invalid.greetings.workday.start = '11:00';
  invalid.greetings.workday.end = '07:00';
  assert.throws(() => validateConfig(invalid), /must be earlier/);

  invalid.greetings.workday.start = '07:00';
  invalid.greetings.workday.end = '11:00';
  invalid.performance.memoryLimitMb = 200;
  assert.throws(() => validateConfig(invalid), /between 800 and 1536/);

  invalid.performance.memoryLimitMb = 1024;
  invalid.performance.panelDistance = 29;
  assert.throws(() => validateConfig(invalid), /between 2 and 28/);
});
