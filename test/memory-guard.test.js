const test = require('node:test');
const assert = require('node:assert/strict');
const { MemoryGuard } = require('../src/core/memory-guard');

const SECOND = 1000;
const config = { enabled: true, limitMb: 1000 };

test('memory guard ignores startup, spikes and disabled protection', () => {
  const guard = new MemoryGuard({ startedAt: 0, graceMs: 5 * SECOND, sustainedMs: 3 * SECOND });
  assert.equal(guard.evaluate({ appMemoryMb: 1200 }, config, {}, 1000).reason, 'grace');
  assert.equal(guard.evaluate({ appMemoryMb: 1200 }, config, {}, 6000).reason, 'observing');
  assert.equal(guard.evaluate({ appMemoryMb: 900 }, config, {}, 7000).reason, 'below-limit');
  assert.equal(guard.evaluate({ appMemoryMb: 2000 }, { enabled: false, limitMb: 1000 }, {}, 9000).reason, 'disabled');
});

const blockerCases = [
  ['active tasks', { tasksActive: true }, 'busy'],
  ['settings', { settingsOpen: true }, 'busy'],
  ['clock', { clockOpen: true }, 'busy'],
  ['ringing alarm', { alarmRinging: true }, 'busy'],
  ['update install', { updateInstalling: true }, 'update-installing'],
];

test('sustained pressure respects every quit blocker and quits once it is gone', () => {
  for (const [label, blockers, reason] of blockerCases) {
    const guard = new MemoryGuard({ startedAt: 0, graceMs: 0, sustainedMs: 3 * SECOND });
    guard.evaluate({ appMemoryMb: 1100 }, config, {}, 1000);
    assert.deepEqual(
      guard.evaluate({ appMemoryMb: 1100 }, config, blockers, 4000),
      { action: 'deferred', reason },
      label,
    );
    assert.equal(guard.evaluate({ appMemoryMb: 1100 }, config, {}, 5000).action, 'quit', label);
  }
});

test('emergency pressure respects the same quit blockers and quits once they are gone', () => {
  for (const [label, blockers, reason] of blockerCases) {
    const guard = new MemoryGuard({
      startedAt: 0,
      graceMs: 0,
      sustainedMs: 999 * SECOND,
      emergencySustainedMs: SECOND,
      emergencyMultiplier: 1.5,
    });
    guard.evaluate({ appMemoryMb: 1600 }, config, {}, 1000);
    assert.deepEqual(
      guard.evaluate({ appMemoryMb: 1600 }, config, blockers, 2000),
      { action: 'deferred', reason },
      label,
    );
    assert.equal(guard.evaluate({ appMemoryMb: 1600 }, config, {}, 3000).action, 'quit', label);
  }
});
