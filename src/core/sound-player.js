const { WINDOWS_SYSTEM_SOUND_SCHEME, isValidTaskCompleteSoundId } = require('./sound-catalog');

const WINDOWS_SOUND_FILES = Object.freeze({
  Glass: Object.freeze(['Windows Notify.wav', 'Windows Ding.wav']),
  Ping: Object.freeze(['Windows Ding.wav', 'Windows Notify.wav']),
  Hero: Object.freeze(['Windows Logon.wav', 'Windows Foreground.wav']),
  Submarine: Object.freeze(['Windows Background.wav', 'Windows Hardware Fail.wav']),
  Tink: Object.freeze(['Windows Hardware Insert.wav', 'Windows Notify.wav']),
  Pop: Object.freeze(['Windows Pop-up Blocked.wav', 'Windows Navigation Start.wav']),
  Purr: Object.freeze(['Windows Navigation Start.wav', 'Windows Background.wav']),
  Bottle: Object.freeze(['Windows Hardware Remove.wav', 'Windows Hardware Insert.wav']),
  Funk: Object.freeze(['Windows Foreground.wav', 'Windows Exclamation.wav']),
});

function windowsSoundId(soundPath) {
  if (typeof soundPath !== 'string' || !soundPath.startsWith(WINDOWS_SYSTEM_SOUND_SCHEME)) return null;
  const id = soundPath.slice(WINDOWS_SYSTEM_SOUND_SCHEME.length);
  return isValidTaskCompleteSoundId(id) ? id : null;
}

function windowsSoundScript(id) {
  const candidates = WINDOWS_SOUND_FILES[id];
  if (!candidates) return null;
  const candidateLiteral = candidates.map((name) => `'${name.replace(/'/g, "''")}'`).join(', ');
  return [
    "$ErrorActionPreference = 'Stop'",
    "$mediaRoot = Join-Path $env:WINDIR 'Media'",
    `$soundPath = @(${candidateLiteral}) | ForEach-Object { Join-Path $mediaRoot $_ } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1`,
    'if ($null -ne $soundPath) {',
    '  $player = [System.Media.SoundPlayer]::new($soundPath)',
    '  $player.PlaySync()',
    '} else {',
    '  [System.Media.SystemSounds]::Asterisk.Play()',
    '  Start-Sleep -Milliseconds 250',
    '}',
  ].join('; ');
}

function playTaskSoundFile(soundPath, options = {}) {
  const {
    execFile: execFileImpl,
    beep = () => {},
    platform = process.platform,
    onError = () => {},
  } = options;

  if (!soundPath) return false;
  if (platform === 'darwin') {
    if (typeof execFileImpl !== 'function') return false;
    execFileImpl('/usr/bin/afplay', [soundPath], (error) => {
      if (!error) return;
      onError(error);
      beep();
    });
    return true;
  }
  if (platform === 'win32') {
    const id = windowsSoundId(soundPath);
    const script = id ? windowsSoundScript(id) : null;
    if (!script || typeof execFileImpl !== 'function') {
      beep();
      return true;
    }
    execFileImpl(
      options.powershellExecutable || 'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true },
      (error) => {
        if (!error) return;
        onError(error);
        beep();
      },
    );
    return true;
  }
  beep();
  return true;
}

module.exports = {
  WINDOWS_SOUND_FILES,
  playTaskSoundFile,
  windowsSoundId,
  windowsSoundScript,
};
