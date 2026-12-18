const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BatteryThresholdTracker,
  WINDOWS_BATTERY_QUERY,
  parsePmsetBattery,
  parseWindowsBattery,
  readBattery,
  readWindowsBattery,
} = require('../src/core/battery-monitor');

test('parses macOS pmset battery output without a shell', () => {
  const sample = parsePmsetBattery("Now drawing from 'Battery Power'\n -InternalBattery-0\t3%; discharging; 0:07 remaining present: true\n");
  assert.deepEqual(sample, {
    percentage: 3,
    powerSource: 'Battery Power',
    onBattery: true,
    charging: false,
  });
});

test('alerts once per discharge cycle and chooses 2% when 3% was skipped', () => {
  const alerts = [];
  const tracker = new BatteryThresholdTracker((threshold) => alerts.push(threshold));
  tracker.update({ percentage: 19, onBattery: true });
  tracker.update({ percentage: 19, onBattery: true });
  tracker.update({ percentage: 9, onBattery: true });
  tracker.update({ percentage: 4, onBattery: true });
  tracker.update({ percentage: 2, onBattery: true });
  tracker.update({ percentage: 2, onBattery: true });
  assert.deepEqual(alerts, [20, 10, 5, 2]);

  tracker.update({ percentage: 60, onBattery: false });
  tracker.update({ percentage: 3, onBattery: true });
  assert.deepEqual(alerts, [20, 10, 5, 2, 3]);
});

test('parses Windows CIM battery records and protects the lowest exposed pack', () => {
  assert.deepEqual(parseWindowsBattery('[{"percentage":62,"status":2},{"percentage":18,"status":1}]'), {
    available: true,
    percentage: 18,
    powerSource: 'Battery Power',
    onBattery: true,
    charging: false,
  });
  assert.deepEqual(parseWindowsBattery('{"percentage":91,"status":6}'), {
    available: true,
    percentage: 91,
    powerSource: 'AC Power',
    onBattery: false,
    charging: true,
  });
});

test('treats a Windows desktop without Win32_Battery records as unavailable', () => {
  assert.deepEqual(parseWindowsBattery('\uFEFF {"available":false}\r\n'), {
    available: false,
    percentage: null,
    powerSource: 'Unavailable',
    onBattery: false,
    charging: false,
  });
});

test('rejects malformed Windows battery data instead of guessing', () => {
  assert.throws(() => parseWindowsBattery('{"percentage":101,"status":1}'), /invalid battery result/);
  assert.throws(() => parseWindowsBattery('Get-CimInstance failed'), /Unable to parse/);
});

test('reads Windows battery data through a bounded non-interactive PowerShell call', async () => {
  let invocation;
  const sample = await readWindowsBattery((command, args, options, callback) => {
    invocation = { command, args, options };
    callback(null, '[{"percentage":44,"status":1}]', '');
  });

  assert.equal(invocation.command, 'powershell.exe');
  assert.deepEqual(invocation.args.slice(0, 3), ['-NoLogo', '-NoProfile', '-NonInteractive']);
  assert.equal(invocation.args.at(-1), WINDOWS_BATTERY_QUERY);
  assert.equal(invocation.options.windowsHide, true);
  assert.equal(invocation.options.timeout, 5000);
  assert.equal(sample.percentage, 44);
  assert.equal(sample.onBattery, true);
});

test('platform battery dispatcher is quiet and unavailable on unsupported desktops', async () => {
  assert.deepEqual(await readBattery({ platform: 'linux' }), {
    available: false,
    percentage: null,
    powerSource: 'Unavailable',
    onBattery: false,
    charging: false,
  });
});
