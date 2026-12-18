const path = require('node:path');

function windowsLoginExecutable(execPath, environment = process.env) {
  const portablePath = environment?.PORTABLE_EXECUTABLE_FILE;
  const selected = typeof portablePath === 'string' && portablePath.trim() ? portablePath : execPath;
  if (typeof selected !== 'string' || !path.win32.isAbsolute(selected)) {
    throw new Error('Windows 登录启动路径必须是绝对路径');
  }
  return selected;
}

function loginItemOptions(enabled, options = {}) {
  const platform = options.platform || process.platform;
  const result = { openAtLogin: Boolean(enabled) };
  if (platform !== 'win32') return result;

  const executablePath = windowsLoginExecutable(options.execPath || process.execPath, options.environment);
  return { ...result, path: executablePath };
}

module.exports = {
  loginItemOptions,
  windowsLoginExecutable,
};
