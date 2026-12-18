const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const settingsCss = fs.readFileSync(path.join(root, 'src', 'styles', 'settings.css'), 'utf8');
const clockCss = fs.readFileSync(path.join(root, 'src', 'styles', 'clock.css'), 'utf8');
const settingsHtml = fs.readFileSync(path.join(root, 'src', 'settings.html'), 'utf8');
const settingsJs = fs.readFileSync(path.join(root, 'src', 'settings.js'), 'utf8');
const mainJs = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');

function assertSystemDarkTheme(css, surfaceSelector) {
  assert.match(css, /color-scheme:\s*light dark;/);
  assert.match(css, /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/);
  assert.match(css, /@media\s*\(prefers-color-scheme:\s*dark\)[\s\S]*?color-scheme:\s*dark;/);
  assert.match(css, /@media\s*\(prefers-color-scheme:\s*dark\)[\s\S]*?--canvas:\s*#[0-9a-f]{6};/i);
  assert.match(css, new RegExp(`${surfaceSelector}\\s*\\{[\\s\\S]*?background:\\s*var\\(--surface`));
}

test('settings and clock windows follow the system dark preference with semantic surfaces', () => {
  assertSystemDarkTheme(settingsCss, '\\.card');
  assertSystemDarkTheme(clockCss, '\\.card');
  assert.match(settingsCss, /body\s*\{[\s\S]*?background:\s*var\(--page-background\);/);
  assert.match(settingsCss, /input\[type="time"\],[\s\S]*?background:\s*var\(--control-surface\);/);
  assert.match(clockCss, /body\s*\{[\s\S]*?background:\s*var\(--page-background\);/);
  assert.match(clockCss, /input,[\s\S]*?background:\s*var\(--surface-solid\);/);
  assert.match(mainJs, /nativeTheme\.shouldUseDarkColors/);
  assert.match(mainJs, /nativeTheme\.on\('updated', syncAuxiliaryWindowBackgrounds\)/);
  assert.match(mainJs, /setBackgroundColor\(auxiliarySurfaceBackground\('settings'\)\)/);
});

test('Windows Local settings copy is platform-gated and names real platform behavior', () => {
  assert.match(settingsJs, /function isWindowsLocal\(\) \{ return runtimePlatform === 'win32'; \}/);
  assert.match(settingsJs, /setRuntimePlatform\(result\.platform\)/);
  assert.match(settingsJs, /Windows system tray/);
  assert.match(settingsJs, /Windows 系统托盘/);
  assert.match(settingsJs, /Classic Outlook local calendar reminders/);
  assert.match(settingsJs, /Classic Outlook 本地日历提醒/);
  assert.match(settingsJs, /downloads only the exact Windows x64 installer/);
  assert.match(settingsJs, /下载准确匹配的 Windows x64 安装包/);
  assert.match(settingsJs, /formattedProductVersion/);
  assert.doesNotMatch(settingsJs, /Windows updates are manual/);
  assert.doesNotMatch(settingsJs, /if \(isWindowsLocal\(\)\) return;/);
  assert.match(settingsJs, /unavailable: 'Classic Outlook unavailable or not installed'/);
  assert.match(settingsJs, /function applyUiLocale\([\s\S]*?renderIntegrationStatus\(currentIntegrationStatus\);\s*applyPlatformCopy\(\);/);
  assert.match(settingsJs, /function renderConfig\([\s\S]*?updateFormValidity\(\);\s*applyPlatformCopy\(\);/);
  assert.match(settingsJs, /setCustomValidity\(tr\('请选择开始时间。'\)\)/);
  assert.match(settingsJs, /tr\('保存失败：\{message\}'/);
  assert.match(settingsJs, /tr\('恢复所有默认设置？'\)/);
  assert.match(settingsJs, /setting\?\.path === 'startup\.launchAtLogin'/);
});

test('platform copy hooks retain the macOS legacy copy as the non-Windows baseline', () => {
  for (const id of [
    'connections-nav-hint',
    'launch-at-login-note',
    'app-update-note',
    'calendar-integration-label',
  ]) {
    assert.match(settingsHtml, new RegExp(`id="${id}"`));
  }
  assert.match(settingsHtml, /macOS 日历提醒/);
  assert.match(settingsHtml, /与你的 Mac 芯片匹配/);
  assert.match(settingsHtml, /不会占用程序坞/);
  assert.match(settingsJs, /If the current location is read-only/);
  assert.match(settingsJs, /Apple silicon/);
});

test('the DIY page owns the alarm style picker and previews the selected clock', () => {
  assert.match(settingsJs, /Alarm style and position/);
  assert.match(settingsJs, /compatibleAccessories\([\s\S]*?slot\.key/);
  assert.match(settingsJs, /currentAccessorySpec\(\)\.equipped\.clock \|\| 'alarm-clock'/);
  assert.match(settingsJs, /tuningFieldsForAccessory\(select\.value \|\| slot\.systemAccessoryId\)/);
});
