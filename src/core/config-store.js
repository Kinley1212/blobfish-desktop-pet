const fs = require('fs');
const path = require('path');
const {
  DEFAULT_NEEDS_INPUT_SOUND_ID,
  DEFAULT_TASK_COMPLETE_SOUND_ID,
  isValidTaskCompleteSoundId,
} = require('./sound-catalog');
const { PET_SCALE_MAX, PET_SCALE_MIN } = require('./pet-window-geometry');
const { normalizeDiyMap } = require('./diy-model');
const { normalizeAccessoryMap } = require('./accessory-model');
const { normalizeLocale } = require('./ui-i18n');

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  ui: Object.freeze({ locale: 'zh-CN' }),
  schedule: Object.freeze({
    workdays: Object.freeze([1, 2, 3, 4, 5]),
    lunchTime: '13:00',
    offWorkTime: '19:00',
    halfHourReminders: true,
    lunchReminder: true,
    offWorkReminder: true,
  }),
  greetings: Object.freeze({
    workday: Object.freeze({ enabled: true, start: '07:00', end: '11:00' }),
    dayOff: Object.freeze({ enabled: true, start: '07:00', end: '18:00' }),
  }),
  quietHours: Object.freeze({ enabled: false, start: '22:30', end: '08:30' }),
  language: Object.freeze({
    packId: 'blobfish-zh-TW',
    idleEnabled: true,
    rareEnabled: true,
    idleMinMinutes: 12,
    idleMaxMinutes: 35,
    categories: Object.freeze({
      schedule: true,
      system: true,
      calendar: true,
      agents: true,
      clock: true,
    }),
  }),
  pet: Object.freeze({
    characterPackId: 'blobfish',
    speed: 1.5,
    scale: 1,
    roamWhenTasks: true,
    roamWhenNoTasks: false,
    flipOnBounce: true,
    moveAxis: 'horizontal',
    customization: Object.freeze({}),
    accessories: Object.freeze({}),
  }),
  startup: Object.freeze({ launchAtLogin: false }),
  performance: Object.freeze({
    panelEnabled: false,
    autoQuitEnabled: false,
    memoryLimitMb: 1024,
    panelSide: 'left',
    panelVerticalPosition: 0.5,
    panelDistance: 6,
  }),
  integrations: Object.freeze({ calendar: false, codex: true, claudeCode: true }),
  privacy: Object.freeze({ includeTaskTitles: false, includeCalendarTitles: true }),
  sound: Object.freeze({
    taskComplete: Object.freeze({ enabled: true, soundId: DEFAULT_TASK_COMPLETE_SOUND_ID }),
    needsInput: Object.freeze({ enabled: true, soundId: DEFAULT_NEEDS_INPUT_SOUND_ID }),
  }),
});

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function assertObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object`);
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') throw new Error(`${label} must be a boolean`);
  return value;
}

function requireTime(value, label) {
  if (typeof value !== 'string' || !TIME_PATTERN.test(value)) throw new Error(`${label} must use HH:MM`);
  return value;
}

function timeToMinutes(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function requireForwardTimeRange(start, end, label) {
  if (timeToMinutes(start) >= timeToMinutes(end)) {
    throw new Error(`${label}.start must be earlier than ${label}.end`);
  }
}

function requireNumber(value, label, min, max) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}`);
  }
  return value;
}

function requirePackId(value, label = 'language.packId') {
  if (typeof value !== 'string' || !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(value)) {
    throw new Error(`${label} is invalid`);
  }
  return value;
}

// An unknown/removed sound id shouldn't brick the whole config load, so an
// invalid value quietly falls back to the default rather than throwing.
function normalizeSoundSetting(value, fallback, label) {
  assertObject(value, label);
  return {
    enabled: requireBoolean(value.enabled, `${label}.enabled`),
    soundId: isValidTaskCompleteSoundId(value.soundId) ? value.soundId : fallback.soundId,
  };
}

function validateConfig(input) {
  assertObject(input, 'config');
  const ui = input.ui === undefined ? DEFAULT_CONFIG.ui : input.ui;
  assertObject(ui, 'ui');
  assertObject(input.schedule, 'schedule');
  const greetings = input.greetings === undefined ? DEFAULT_CONFIG.greetings : input.greetings;
  assertObject(greetings, 'greetings');
  assertObject(greetings.workday, 'greetings.workday');
  assertObject(greetings.dayOff, 'greetings.dayOff');
  assertObject(input.quietHours, 'quietHours');
  assertObject(input.language, 'language');
  assertObject(input.language.categories, 'language.categories');
  assertObject(input.pet, 'pet');
  const startup = input.startup === undefined ? DEFAULT_CONFIG.startup : input.startup;
  assertObject(startup, 'startup');
  const performance = input.performance === undefined ? DEFAULT_CONFIG.performance : input.performance;
  assertObject(performance, 'performance');
  assertObject(input.integrations, 'integrations');
  assertObject(input.privacy, 'privacy');
  const sound = input.sound === undefined ? DEFAULT_CONFIG.sound : input.sound;
  assertObject(sound, 'sound');
  const taskCompleteSound = sound.taskComplete === undefined
    ? DEFAULT_CONFIG.sound.taskComplete
    : sound.taskComplete;
  const needsInputSound = sound.needsInput === undefined
    ? {
        ...DEFAULT_CONFIG.sound.needsInput,
        enabled: taskCompleteSound.enabled === undefined
          ? DEFAULT_CONFIG.sound.needsInput.enabled
          : taskCompleteSound.enabled,
      }
    : sound.needsInput;

  if (input.version !== 1) throw new Error('Unsupported config version');
  if (!Array.isArray(input.schedule.workdays) || input.schedule.workdays.length > 7) {
    throw new Error('schedule.workdays must be an array');
  }
  const workdays = [...new Set(input.schedule.workdays)];
  if (workdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('schedule.workdays entries must be integers from 0 to 6');
  }

  const config = {
    version: 1,
    ui: {
      locale: normalizeLocale(ui.locale),
    },
    schedule: {
      workdays: workdays.sort((a, b) => a - b),
      lunchTime: requireTime(input.schedule.lunchTime, 'schedule.lunchTime'),
      offWorkTime: requireTime(input.schedule.offWorkTime, 'schedule.offWorkTime'),
      halfHourReminders: requireBoolean(input.schedule.halfHourReminders, 'schedule.halfHourReminders'),
      lunchReminder: requireBoolean(input.schedule.lunchReminder, 'schedule.lunchReminder'),
      offWorkReminder: requireBoolean(input.schedule.offWorkReminder, 'schedule.offWorkReminder'),
    },
    greetings: {
      workday: {
        enabled: requireBoolean(greetings.workday.enabled, 'greetings.workday.enabled'),
        start: requireTime(greetings.workday.start, 'greetings.workday.start'),
        end: requireTime(greetings.workday.end, 'greetings.workday.end'),
      },
      dayOff: {
        enabled: requireBoolean(greetings.dayOff.enabled, 'greetings.dayOff.enabled'),
        start: requireTime(greetings.dayOff.start, 'greetings.dayOff.start'),
        end: requireTime(greetings.dayOff.end, 'greetings.dayOff.end'),
      },
    },
    quietHours: {
      enabled: requireBoolean(input.quietHours.enabled, 'quietHours.enabled'),
      start: requireTime(input.quietHours.start, 'quietHours.start'),
      end: requireTime(input.quietHours.end, 'quietHours.end'),
    },
    language: {
      packId: requirePackId(input.language.packId),
      idleEnabled: requireBoolean(input.language.idleEnabled, 'language.idleEnabled'),
      rareEnabled: requireBoolean(input.language.rareEnabled, 'language.rareEnabled'),
      idleMinMinutes: requireNumber(input.language.idleMinMinutes, 'language.idleMinMinutes', 1, 180),
      idleMaxMinutes: requireNumber(input.language.idleMaxMinutes, 'language.idleMaxMinutes', 1, 240),
      categories: {
        schedule: requireBoolean(input.language.categories.schedule, 'language.categories.schedule'),
        system: requireBoolean(input.language.categories.system, 'language.categories.system'),
        calendar: requireBoolean(input.language.categories.calendar, 'language.categories.calendar'),
        agents: requireBoolean(input.language.categories.agents, 'language.categories.agents'),
        clock: input.language.categories.clock === undefined
          ? DEFAULT_CONFIG.language.categories.clock
          : requireBoolean(input.language.categories.clock, 'language.categories.clock'),
      },
    },
    pet: {
      characterPackId: input.pet.characterPackId === undefined
        ? DEFAULT_CONFIG.pet.characterPackId
        : requirePackId(input.pet.characterPackId, 'pet.characterPackId'),
      speed: requireNumber(input.pet.speed, 'pet.speed', 0.25, 4),
      scale: input.pet.scale === undefined
        ? DEFAULT_CONFIG.pet.scale
        : requireNumber(input.pet.scale, 'pet.scale', PET_SCALE_MIN, PET_SCALE_MAX),
      roamWhenTasks: input.pet.roamWhenTasks === undefined
        ? DEFAULT_CONFIG.pet.roamWhenTasks
        : requireBoolean(input.pet.roamWhenTasks, 'pet.roamWhenTasks'),
      roamWhenNoTasks: input.pet.roamWhenNoTasks === undefined
        ? !requireBoolean(input.pet.stopWhenAllTasksComplete, 'pet.stopWhenAllTasksComplete')
        : requireBoolean(input.pet.roamWhenNoTasks, 'pet.roamWhenNoTasks'),
      flipOnBounce: input.pet.flipOnBounce === undefined
        ? DEFAULT_CONFIG.pet.flipOnBounce
        : requireBoolean(input.pet.flipOnBounce, 'pet.flipOnBounce'),
      // Only 'vertical' opts into vertical roaming; anything else (including
      // undefined from configs written before this feature) stays horizontal.
      moveAxis: input.pet.moveAxis === 'vertical' ? 'vertical' : 'horizontal',
      // DIY tweaks are per character pack, and each value is clamped rather
      // than rejected so a hand-edited file can't lock the pet out.
      customization: normalizeDiyMap(input.pet.customization),
      // Equipped accessories are per character pack too, and normalise the
      // same forgiving way: an unknown id simply won't match the catalogue.
      accessories: normalizeAccessoryMap(input.pet.accessories),
    },
    startup: {
      launchAtLogin: requireBoolean(startup.launchAtLogin, 'startup.launchAtLogin'),
    },
    performance: {
      panelEnabled: requireBoolean(performance.panelEnabled, 'performance.panelEnabled'),
      autoQuitEnabled: requireBoolean(performance.autoQuitEnabled, 'performance.autoQuitEnabled'),
      memoryLimitMb: requireNumber(performance.memoryLimitMb, 'performance.memoryLimitMb', 800, 1536),
      panelSide: performance.panelSide === 'right' ? 'right' : 'left',
      panelVerticalPosition: performance.panelVerticalPosition === undefined
        ? DEFAULT_CONFIG.performance.panelVerticalPosition
        : requireNumber(performance.panelVerticalPosition, 'performance.panelVerticalPosition', 0, 1),
      panelDistance: performance.panelDistance === undefined
        ? DEFAULT_CONFIG.performance.panelDistance
        : requireNumber(performance.panelDistance, 'performance.panelDistance', 2, 28),
    },
    integrations: {
      calendar: requireBoolean(input.integrations.calendar, 'integrations.calendar'),
      codex: requireBoolean(input.integrations.codex, 'integrations.codex'),
      claudeCode: requireBoolean(input.integrations.claudeCode, 'integrations.claudeCode'),
    },
    privacy: {
      includeTaskTitles: requireBoolean(input.privacy.includeTaskTitles, 'privacy.includeTaskTitles'),
      includeCalendarTitles: requireBoolean(input.privacy.includeCalendarTitles, 'privacy.includeCalendarTitles'),
    },
    sound: {
      taskComplete: normalizeSoundSetting(taskCompleteSound, DEFAULT_CONFIG.sound.taskComplete, 'sound.taskComplete'),
      needsInput: normalizeSoundSetting(needsInputSound, DEFAULT_CONFIG.sound.needsInput, 'sound.needsInput'),
    },
  };

  if (config.language.idleMinMinutes > config.language.idleMaxMinutes) {
    throw new Error('language.idleMinMinutes cannot exceed idleMaxMinutes');
  }
  requireForwardTimeRange(config.greetings.workday.start, config.greetings.workday.end, 'greetings.workday');
  requireForwardTimeRange(config.greetings.dayOff.start, config.greetings.dayOff.end, 'greetings.dayOff');
  return config;
}

class ConfigStore {
  constructor(directory, options = {}) {
    this.directory = directory;
    this.filePath = path.join(directory, options.filename || 'settings.json');
    this.config = clone(DEFAULT_CONFIG);
    this.loadWarning = null;
  }

  load() {
    this.loadWarning = null;
    if (!fs.existsSync(this.filePath)) return this.get();
    try {
      this.config = validateConfig(JSON.parse(fs.readFileSync(this.filePath, 'utf8')));
    } catch (error) {
      this.loadWarning = `设置文件无效，已临时使用默认值：${error.message}`;
      console.error(this.loadWarning);
      this.config = clone(DEFAULT_CONFIG);
    }
    return this.get();
  }

  get() {
    return clone(this.config);
  }

  save(nextConfig) {
    const validated = validateConfig(nextConfig);
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tempPath, `${JSON.stringify(validated, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tempPath, this.filePath);
    } finally {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    }
    this.config = validated;
    this.loadWarning = null;
    return this.get();
  }

  reset() {
    return this.save(clone(DEFAULT_CONFIG));
  }
}

module.exports = {
  ConfigStore,
  DEFAULT_CONFIG,
  TIME_PATTERN,
  validateConfig,
};
