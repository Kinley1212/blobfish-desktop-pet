const assert = require('node:assert/strict');
const test = require('node:test');

const {
  loginItemOptions,
  windowsLoginExecutable,
} = require('../src/core/startup-launch');

test('installed Windows builds register their stable executable for login startup', () => {
  assert.deepEqual(loginItemOptions(true, {
    platform: 'win32',
    execPath: 'C:\\Users\\fish\\AppData\\Local\\Programs\\Blobfish\\Blobfish.exe',
    environment: {},
  }), {
    openAtLogin: true,
    path: 'C:\\Users\\fish\\AppData\\Local\\Programs\\Blobfish\\Blobfish.exe',
  });
});

test('portable Windows builds register the outer portable executable instead of the temporary child', () => {
  const outerPath = 'D:\\Pets\\Blobfish-Windows-Local-Portable.exe';
  assert.equal(windowsLoginExecutable('C:\\Temp\\blobfish\\Blobfish.exe', {
    PORTABLE_EXECUTABLE_FILE: outerPath,
  }), outerPath);
  assert.deepEqual(loginItemOptions(false, {
    platform: 'win32',
    execPath: 'C:\\Temp\\blobfish\\Blobfish.exe',
    environment: { PORTABLE_EXECUTABLE_FILE: outerPath },
  }), { openAtLogin: false, path: outerPath });
});

test('macOS login startup keeps the native Electron options', () => {
  assert.deepEqual(loginItemOptions(true, {
    platform: 'darwin',
    execPath: '/Applications/Blobfish.app/Contents/MacOS/Blobfish',
    environment: {},
  }), { openAtLogin: true });
});

test('Windows login startup rejects a relative portable executable override', () => {
  assert.throws(() => loginItemOptions(true, {
    platform: 'win32',
    execPath: 'C:\\Program Files\\Blobfish\\Blobfish.exe',
    environment: { PORTABLE_EXECUTABLE_FILE: '.\\Blobfish-Portable.exe' },
  }), /必须是绝对路径/);
});
