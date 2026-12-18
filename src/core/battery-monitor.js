const { execFile } = require('child_process');

const DEFAULT_THRESHOLDS = Object.freeze([20, 10, 5, 3, 2]);
const WINDOWS_BATTERY_UNAVAILABLE = Object.freeze({
  available: false,
  percentage: null,
  powerSource: 'Unavailable',
  onBattery: false,
  charging: false,
});
const WINDOWS_DISCHARGING_STATUSES = new Set([1, 4, 5]);
const WINDOWS_CHARGING_STATUSES = new Set([6, 7, 8, 9]);
const WINDOWS_BATTERY_QUERY = [
  "$ErrorActionPreference = 'Stop'",
  '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)',
  '$items = @(Get-CimInstance -ClassName Win32_Battery | ForEach-Object { [PSCustomObject]@{ percentage = $_.EstimatedChargeRemaining; status = $_.BatteryStatus } })',
  "if ($items.Count -eq 0) { Write-Output '{\"available\":false}' } else { ConvertTo-Json -InputObject $items -Compress }",
].join('; ');

function parsePmsetBattery(output) {
  if (typeof output !== 'string') throw new Error('pmset output must be text');
  const sourceMatch = output.match(/Now drawing from '([^']+)'/);
  const percentageMatch = output.match(/\b(\d{1,3})%/);
  if (!sourceMatch || !percentageMatch) throw new Error('Unable to parse battery status from pmset');

  const percentage = Number(percentageMatch[1]);
  if (!Number.isInteger(percentage) || percentage < 0 || percentage > 100) {
    throw new Error('pmset returned an invalid battery percentage');
  }
  const lower = output.toLowerCase();
  return {
    percentage,
    powerSource: sourceMatch[1],
    onBattery: sourceMatch[1].toLowerCase().includes('battery'),
    charging: lower.includes('; charging;') || lower.includes('; charged;'),
  };
}

function readMacBattery(execFileImpl = execFile) {
  return new Promise((resolve, reject) => {
    execFileImpl('/usr/bin/pmset', ['-g', 'batt'], { timeout: 5000, maxBuffer: 64 * 1024 }, (error, stdout) => {
      if (error) {
        reject(new Error(`Unable to read battery status: ${error.message}`));
        return;
      }
      try {
        resolve(parsePmsetBattery(stdout));
      } catch (parseError) {
        reject(parseError);
      }
    });
  });
}

function parseWindowsBattery(output) {
  if (typeof output !== 'string') throw new Error('PowerShell battery output must be text');
  const normalized = output.replace(/^\uFEFF/, '').trim();
  if (!normalized) throw new Error('PowerShell returned an empty battery result');

  let parsed;
  try {
    parsed = JSON.parse(normalized);
  } catch {
    throw new Error('Unable to parse battery status from PowerShell');
  }
  if (parsed?.available === false) return { ...WINDOWS_BATTERY_UNAVAILABLE };

  const batteries = (Array.isArray(parsed) ? parsed : [parsed]).map((battery) => ({
    percentage: Number(battery?.percentage),
    status: Number(battery?.status),
  }));
  if (batteries.length === 0) return { ...WINDOWS_BATTERY_UNAVAILABLE };
  if (batteries.some((battery) => (
    !Number.isInteger(battery.percentage)
    || battery.percentage < 0
    || battery.percentage > 100
    || !Number.isInteger(battery.status)
  ))) {
    throw new Error('PowerShell returned an invalid battery result');
  }

  // Win32_Battery usually exposes one composite record. On machines that
  // expose multiple packs, the lowest pack is deliberately used so a weak
  // detachable/secondary battery cannot silently cross an alert threshold.
  const percentage = Math.min(...batteries.map((battery) => battery.percentage));
  const onBattery = batteries.some((battery) => WINDOWS_DISCHARGING_STATUSES.has(battery.status));
  const charging = batteries.some((battery) => WINDOWS_CHARGING_STATUSES.has(battery.status));
  return {
    available: true,
    percentage,
    powerSource: onBattery ? 'Battery Power' : 'AC Power',
    onBattery,
    charging,
  };
}

function readWindowsBattery(execFileImpl = execFile, options = {}) {
  const powershellExecutable = options.powershellExecutable || 'powershell.exe';
  return new Promise((resolve, reject) => {
    execFileImpl(
      powershellExecutable,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_BATTERY_QUERY],
      {
        timeout: 5000,
        maxBuffer: 64 * 1024,
        encoding: 'utf8',
        windowsHide: true,
      },
      (error, stdout) => {
        if (error) {
          reject(new Error(`Unable to read battery status: ${error.message}`));
          return;
        }
        try {
          resolve(parseWindowsBattery(stdout));
        } catch (parseError) {
          reject(parseError);
        }
      },
    );
  });
}

function readBattery(options = {}) {
  const platform = options.platform || process.platform;
  const execFileImpl = options.execFile || execFile;
  if (platform === 'darwin') return readMacBattery(execFileImpl);
  if (platform === 'win32') return readWindowsBattery(execFileImpl, options);
  return Promise.resolve({ ...WINDOWS_BATTERY_UNAVAILABLE });
}

class BatteryThresholdTracker {
  constructor(onThreshold, thresholds = DEFAULT_THRESHOLDS) {
    if (typeof onThreshold !== 'function') throw new TypeError('BatteryThresholdTracker requires a callback');
    this.onThreshold = onThreshold;
    this.thresholds = [...thresholds].sort((a, b) => b - a);
    this.notified = new Set();
  }

  update(sample) {
    if (!sample || !Number.isInteger(sample.percentage)) return null;
    if (!sample.onBattery) {
      this.notified.clear();
      return null;
    }

    const crossed = this.thresholds.filter((threshold) => sample.percentage <= threshold && !this.notified.has(threshold));
    if (crossed.length === 0) return null;
    for (const threshold of crossed) this.notified.add(threshold);
    const selected = Math.min(...crossed);
    this.onThreshold(selected, sample);
    return selected;
  }
}

module.exports = {
  BatteryThresholdTracker,
  DEFAULT_THRESHOLDS,
  WINDOWS_BATTERY_QUERY,
  WINDOWS_BATTERY_UNAVAILABLE,
  parsePmsetBattery,
  parseWindowsBattery,
  readBattery,
  readMacBattery,
  readWindowsBattery,
};
