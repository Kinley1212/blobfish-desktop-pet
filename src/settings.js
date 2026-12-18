const form = document.getElementById('settings-form');
const status = document.getElementById('status');
const saveButton = form.querySelector('button[type="submit"]');
const resetButton = document.getElementById('reset-button');
const speedInput = document.getElementById('pet-speed');
const speedOutput = document.getElementById('speed-output');
const scaleInput = document.getElementById('pet-scale');
const scaleOutput = document.getElementById('scale-output');
const defaultPetScaleMax = Number(scaleInput.max) || 1.5;
const agentProviders = ['codex', 'claude'];
const integrationControls = Object.fromEntries(agentProviders.map((provider) => [provider, {
  primary: document.getElementById(`connect-${provider}`),
  repair: document.getElementById(`repair-${provider}`),
  disconnect: document.getElementById(`disconnect-${provider}`),
  details: document.getElementById(`${provider}-connection-details`),
}]));
const appUpdateControls = {
  check: document.getElementById('check-app-update'),
  install: document.getElementById('install-app-update'),
  status: document.getElementById('app-update-status'),
};
const openClockButton = document.getElementById('open-clock');
const integrationResults = {};
const connectionTestTimers = {};
const integrationOperations = new Map();
let appUpdateResult = null;
let charactersById = new Map();
let activeSettingsCopy = null;
let diyMap = {};
let diyArt = null;
let accessoryMap = {};
let accessoryCatalog = [];
let runtimeAppVersion = '';
let currentIntegrationStatus = {};
const diyModel = globalThis.diyModel;
const accessoryModel = globalThis.accessoryModel;
const diyLoadGate = accessoryModel.createLatestRequestGate();
const panelTabs = [...document.querySelectorAll('.nav-item[data-panel]')];
const panels = [...document.querySelectorAll('.settings-panel[data-panel-name]')];
const uiI18n = globalThis.uiI18n;
let currentUiLocale = uiI18n.DEFAULT_LOCALE;
let runtimePlatform = 'darwin';

function byId(id) { return document.getElementById(id); }
function setChecked(id, value) { byId(id).checked = value; }
function setValue(id, value) { byId(id).value = value; }
function tr(key, values) { return uiI18n.t(currentUiLocale, key, values); }
function isWindowsLocal() { return runtimePlatform === 'win32'; }

function setRuntimePlatform(platform) {
  runtimePlatform = platform === 'win32' ? 'win32' : 'darwin';
  document.documentElement.dataset.platform = runtimePlatform;
  applyPlatformCopy();
}

function applyPlatformCopy() {
  if (!isWindowsLocal()) return;
  const english = currentUiLocale === 'en';
  document.title = english ? 'Blobfish Windows Local Settings' : '水滴鱼 Windows 本地版设置';
  byId('connections-nav-hint').textContent = english
    ? 'Codex, Claude, Classic Outlook'
    : 'Codex、Claude、Classic Outlook';
  byId('entry-hint').textContent = english
    ? 'Right-click the pet, or click the Blobfish icon in the Windows system tray, to return here.'
    : '右键角色，或点击 Windows 系统托盘里的水滴鱼图标，可以随时回到这里。';
  byId('launch-at-login-note').textContent = english
    ? 'Starts in the background and stays in the Windows system tray without occupying the taskbar.'
    : '在后台启动并留在 Windows 系统托盘，不占用任务栏。';
  byId('app-update-title').textContent = english ? 'Software updates' : '软件更新';
  byId('app-update-note').textContent = english
    ? 'Checks the official GitHub Release, downloads only the exact Windows x64 installer, and verifies its SHA-256 before launching it. The package is unsigned and may trigger SmartScreen.'
    : '只检查 GitHub 正式 Release，下载准确匹配的 Windows x64 安装包，并在启动前校验 SHA-256。安装包未签名，可能触发 SmartScreen。';
  byId('calendar-integration-label').textContent = english
    ? 'Classic Outlook local calendar reminders'
    : 'Classic Outlook 本地日历提醒';
}

function applyUiLocale(locale) {
  currentUiLocale = uiI18n.applyDocument(document, locale);
  setValue('ui-locale', currentUiLocale);
  applyCharacterCopy(byId('character-pack').value);
  for (const option of byId('character-pack').options) {
    option.textContent = uiI18n.localizeCharacterName(
      option.value,
      option.dataset.displayName,
      currentUiLocale,
    );
  }
  for (const selectId of ['sound-needs-input-id', 'sound-task-complete-id']) {
    for (const option of byId(selectId).options) {
      option.textContent = uiI18n.localizeSoundName(
        option.value,
        option.dataset.displayName,
        currentUiLocale,
      );
    }
  }
  if (diyArt) {
    renderDiyControls();
    renderAccessoryControls();
  }
  if (Object.keys(integrationResults).length) {
    for (const provider of agentProviders) {
      if (integrationResults[provider]) renderAgentIntegration(provider, integrationResults[provider]);
    }
  }
  if (runtimeAppVersion) renderAppVersion(runtimeAppVersion);
  if (appUpdateResult) renderAppUpdate(appUpdateResult);
  renderIntegrationStatus(currentIntegrationStatus);
  applyPlatformCopy();
}

function renderAppVersion(version) {
  if (typeof version !== 'string') return;
  runtimeAppVersion = version;
  byId('version-badge').textContent = isWindowsLocal()
    ? (currentUiLocale === 'en' ? `Windows Local · ${version}` : `Windows 本地版 · ${version}`)
    : `Pro${version}`;
}

function activatePanel(panelId, options = {}) {
  const activeTab = panelTabs.find((tab) => tab.dataset.panel === panelId) || panelTabs[0];
  for (const tab of panelTabs) {
    const selected = tab === activeTab;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  for (const panel of panels) panel.hidden = panel.id !== `panel-${activeTab.dataset.panel}`;
  // The preview measures its own bounding boxes, which only works once the
  // panel is actually on screen.
  if (activeTab.dataset.panel === 'diy') renderDiyPreview();
  document.querySelector('.content-scroll').scrollTop = 0;
  if (options.focus) activeTab.focus();
}

function syncDependentControls() {
  const dependencies = [
    ['workday-greeting-enabled', 'workday-greeting-times'],
    ['dayoff-greeting-enabled', 'dayoff-greeting-times'],
    ['quiet-enabled', 'quiet-times'],
    ['idle-enabled', 'idle-time-fields'],
    ['sound-needs-input-enabled', 'sound-needs-input-fields'],
    ['sound-task-complete-enabled', 'sound-task-complete-fields'],
    ['performance-panel-enabled', 'performance-panel-position-fields'],
    ['performance-auto-quit-enabled', 'performance-memory-limit-fields'],
  ];
  for (const [toggleId, groupId] of dependencies) {
    const enabled = byId(toggleId).checked;
    if (!enabled) {
      if (groupId === 'workday-greeting-times') normalizeTimeRange(groupId, '07:00', '11:00');
      if (groupId === 'dayoff-greeting-times') normalizeTimeRange(groupId, '07:00', '18:00');
      if (groupId === 'quiet-times') normalizeTimeRange(groupId, '22:30', '08:30', false);
      if (groupId === 'idle-time-fields') normalizeIdleRange();
    }
    byId(groupId).dataset.disabled = String(!enabled);
    byId(groupId).setAttribute('aria-disabled', String(!enabled));
    byId(groupId).querySelectorAll('input, select, button').forEach((control) => { control.disabled = !enabled; });
  }
  updateFormValidity();
}

function normalizeTimeRange(groupId, defaultStart, defaultEnd, requireForward = true) {
  const inputs = [...byId(groupId).querySelectorAll('input[type="time"]')];
  const invalid = inputs.length !== 2
    || !inputs[0].value
    || !inputs[1].value
    || (requireForward && inputs[0].value >= inputs[1].value);
  if (invalid && inputs.length === 2) {
    inputs[0].value = defaultStart;
    inputs[1].value = defaultEnd;
  }
}

function normalizeIdleRange() {
  const minInput = byId('idle-min');
  const maxInput = byId('idle-max');
  const min = Number(minInput.value);
  const max = Number(maxInput.value);
  if (!Number.isFinite(min) || min < 1 || min > 180 || !Number.isFinite(max) || max < 1 || max > 240 || min > max) {
    minInput.value = '12';
    maxInput.value = '35';
  }
}

function setRangeValidity(startId, endId, message) {
  const start = byId(startId);
  const end = byId(endId);
  start.setCustomValidity('');
  end.setCustomValidity('');
  if (!start.value) start.setCustomValidity(tr('请选择开始时间。'));
  if (!end.value) end.setCustomValidity(tr('请选择结束时间。'));
  if (start.value && end.value && start.value >= end.value) end.setCustomValidity(tr(message));
}

function updateFormValidity() {
  setRangeValidity('workday-greeting-start', 'workday-greeting-end', '结束时间必须晚于开始时间。');
  setRangeValidity('dayoff-greeting-start', 'dayoff-greeting-end', '结束时间必须晚于开始时间。');
  const idleMin = byId('idle-min');
  const idleMax = byId('idle-max');
  idleMax.setCustomValidity(Number(idleMin.value) > Number(idleMax.value)
    ? tr('最长间隔不能短于最短间隔。')
    : '');
}

function validateVisibleForm() {
  updateFormValidity();
  const invalid = form.querySelector('input:invalid, select:invalid');
  if (!invalid) return true;
  const panel = invalid.closest('.settings-panel');
  if (panel) activatePanel(panel.id.replace('panel-', ''));
  invalid.reportValidity();
  invalid.focus();
  return false;
}

function applyCharacterCopy(characterId) {
  const originalCopy = charactersById.get(characterId)?.settingsCopy;
  if (!originalCopy) return;
  const copy = uiI18n.localizeCharacterCopy(characterId, originalCopy, currentUiLocale);
  activeSettingsCopy = copy;
  document.title = copy.windowTitle;
  byId('settings-title').textContent = copy.pageTitle;
  byId('settings-subtitle').textContent = copy.subtitle;
  byId('schedule-title').textContent = copy.scheduleTitle;
  byId('schedule-hint').textContent = copy.scheduleHint;
  byId('greeting-title').textContent = copy.greetingTitle || '每天第一次见面';
  byId('greeting-hint').textContent = copy.greetingHint || '在设定时段内当天第一次打开，角色会说一句早安。';
  byId('quiet-title').textContent = copy.quietTitle;
  byId('quiet-hint').textContent = copy.quietHint;
  byId('personality-title').textContent = copy.personalityTitle;
  byId('personality-hint').textContent = copy.personalityHint;
  byId('motion-title').textContent = copy.motionTitle;
  byId('motion-hint').textContent = copy.motionHint;
  byId('speed-label').textContent = copy.speedLabel;
  byId('roam-without-tasks-label').textContent = copy.roamWithoutTasksLabel;
  byId('roam-without-tasks').setAttribute('aria-label', copy.roamWithoutTasksLabel);
  byId('entry-hint').textContent = copy.entryHint;
  byId('diy-nav-title').textContent = copy.diyNavTitle || '捏鱼';
  byId('diy-nav-hint').textContent = copy.diyNavHint || '身体、鱼鳍、五官';
  byId('panel-diy').dataset.panelName = copy.diyPanelName || copy.diyTitle || '捏鱼';
  byId('diy-kicker').textContent = copy.diyKicker || '自己动手';
  byId('diy-title').textContent = copy.diyTitle || '捏鱼';
  byId('diy-hint').textContent = copy.diyHint || '调身体、鱼鳍和五官。左边实时预览，保存后桌面上的角色才会跟着变。';
  byId('diy-unsupported-copy').textContent = copy.diyUnsupported || '这个形象暂时不支持捏。换回水滴鱼就可以了。';
  byId('diy-preview').setAttribute('aria-label', copy.diyPreviewLabel || '捏鱼预览');
  applyPlatformCopy();
}

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function setBusy(busy) {
  saveButton.disabled = busy;
  resetButton.disabled = busy;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
}

function formattedProductVersion(version) {
  if (!isWindowsLocal()) return `Pro${version}`;
  return currentUiLocale === 'en' ? `Windows Local ${version}` : `Windows 本地版 ${version}`;
}

function renderAppUpdate(result) {
  appUpdateResult = result || null;
  const { check, install, status: updateStatus } = appUpdateControls;
  if (!check || !install || !updateStatus) return;
  check.disabled = false;
  install.hidden = true;
  install.disabled = false;
  if (!result || result.state === 'idle') {
    const current = formattedProductVersion(result?.currentVersion || '…');
    updateStatus.textContent = currentUiLocale === 'en'
      ? `Current version: ${current}. Check GitHub releases whenever you need.`
      : `当前是 ${current}。需要时可以检查 GitHub 的正式版本。`;
    return;
  }
  if (result.state === 'checking') {
    check.disabled = true;
    updateStatus.textContent = currentUiLocale === 'en'
      ? 'Checking the latest GitHub release…'
      : '正在检查 GitHub 的最新正式版本…';
    return;
  }
  if (result.state === 'available') {
    const available = formattedProductVersion(result.version);
    updateStatus.textContent = isWindowsLocal()
      ? (currentUiLocale === 'en'
        ? `${available} is available (${formatBytes(result.asset.size)}). The verified installer will start after download.`
        : `发现 ${available}（${formatBytes(result.asset.size)}）。下载并校验完成后会启动安装程序。`)
      : (currentUiLocale === 'en'
        ? `${available} is available (${formatBytes(result.asset.size)}). The app will replace itself and reopen after download.`
        : `发现 ${available}（${formatBytes(result.asset.size)}）。下载完成后会自动替换并重新打开。`);
    install.hidden = false;
    install.textContent = currentUiLocale === 'en'
      ? `Download and update to ${available}`
      : `下载并更新到 ${available}`;
    return;
  }
  if (result.state === 'up-to-date') {
    const current = formattedProductVersion(result.currentVersion);
    updateStatus.textContent = currentUiLocale === 'en'
      ? `${current} is up to date.`
      : `已是最新版本 ${current}。`;
    return;
  }
  updateStatus.textContent = result.message || (
    currentUiLocale === 'en' ? 'Unable to check GitHub updates right now.' : '暂时无法检查 GitHub 更新。'
  );
}

async function checkAppUpdate() {
  renderAppUpdate({ state: 'checking' });
  try {
    const result = await window.settingsAPI.checkAppUpdate();
    renderAppUpdate(result);
    if (result.state === 'available') {
      const available = formattedProductVersion(result.version);
      showStatus(currentUiLocale === 'en'
        ? `${available} is ready to download and install.`
        : `发现 ${available}，可以直接下载并更新。`);
    }
    else if (result.state === 'error') showStatus(result.message, true);
    return result;
  } catch (error) {
    const result = {
      state: 'error',
      message: currentUiLocale === 'en'
        ? `Unable to check GitHub updates: ${error.message}`
        : `无法检查 GitHub 更新：${error.message}`,
    };
    renderAppUpdate(result);
    showStatus(result.message, true);
    return result;
  }
}

async function installAppUpdate() {
  let update = appUpdateResult;
  if (!update || update.state !== 'available') update = await checkAppUpdate();
  if (!update || update.state !== 'available') return;
  const productVersion = formattedProductVersion(update.version);
  const confirmed = window.confirm(isWindowsLocal()
    ? (currentUiLocale === 'en'
      ? `Download and install ${productVersion}?\n\nThis downloads the ${formatBytes(update.asset.size)} Windows x64 per-user installer, verifies its SHA-256, then quits the pet and starts the installer. The package is unsigned and may trigger SmartScreen.`
      : `下载并安装 ${productVersion} 吗？\n\n将下载 ${formatBytes(update.asset.size)} 的 Windows x64 当前用户安装包，校验 SHA-256 后退出水滴鱼并启动安装。安装包未签名，可能触发 SmartScreen。`)
    : (currentUiLocale === 'en'
      ? `Download and install ${productVersion}?\n\nThis downloads the ${formatBytes(update.asset.size)} ${update.architecture === 'arm64' ? 'Apple silicon' : 'Intel'} build. The pet will quit, install the new version, and reopen automatically.\n\nIf the current location is read-only, the new version will be installed in your personal Applications folder without administrator access; the old copy will remain.`
      : `下载并安装 ${productVersion} 吗？\n\n将下载 ${formatBytes(update.asset.size)} 的 ${update.architecture === 'arm64' ? 'Apple 芯片' : 'Intel'} 版本。下载后水滴鱼会退出、安装新版本并自动重新打开。\n\n如果当前位置不可写，新版会自动安装到你个人的“应用程序”文件夹，不需要管理员权限；这种情况下旧版会保留。`));
  if (!confirmed) return;

  appUpdateControls.check.disabled = true;
  appUpdateControls.install.disabled = true;
  appUpdateControls.status.textContent = currentUiLocale === 'en'
    ? `Preparing to download ${productVersion}…`
    : `准备下载 ${productVersion}…`;
  try {
    const result = await window.settingsAPI.installAppUpdate();
    if (result.state === 'installing') {
      if (isWindowsLocal()) {
        const installing = formattedProductVersion(result.version);
        appUpdateControls.status.textContent = currentUiLocale === 'en'
          ? `${installing} is verified. Quitting and starting the per-user installer…`
          : `${installing} 已校验，正在退出并启动当前用户安装程序…`;
        return;
      }
      const destination = result.installLocation === 'user-applications'
        ? (currentUiLocale === 'en' ? 'your personal Applications folder' : '个人“应用程序”文件夹')
        : (currentUiLocale === 'en' ? 'the current folder' : '当前文件夹');
      appUpdateControls.status.textContent = currentUiLocale === 'en'
        ? `Pro${result.version} verified. Quitting and installing to ${destination}…`
        : `Pro${result.version} 已校验，正在退出并安装到${destination}…`;
    } else if (result.state === 'error') {
      appUpdateControls.check.disabled = false;
      appUpdateControls.install.disabled = false;
      const message = currentUiLocale === 'en'
        ? `Update did not complete: ${result.message}`
        : `更新没有完成：${result.message}`;
      appUpdateControls.status.textContent = message;
      showStatus(message, true);
    }
  } catch (error) {
    appUpdateControls.check.disabled = false;
    appUpdateControls.install.disabled = false;
    const message = currentUiLocale === 'en'
      ? 'Update did not complete. Check again and retry.'
      : '更新没有完成，请重新检查后再试。';
    appUpdateControls.status.textContent = message;
    showStatus(message, true);
  }
}

function renderAppUpdateProgress(progress) {
  if (!progress || typeof progress !== 'object') return;
  const personalApplications = progress.installLocation === 'user-applications';
  if (progress.state === 'preparing' && personalApplications) {
    appUpdateControls.status.textContent = currentUiLocale === 'en'
      ? 'The current location is read-only. The new version will use your personal Applications folder…'
      : '当前位置不可写，将把新版安装到你个人的“应用程序”文件夹…';
  } else if (progress.state === 'downloading') {
    const total = Number(progress.total);
    const received = Number(progress.received);
    const suffix = Number.isFinite(total) && total > 0
      ? `${currentUiLocale === 'en' ? '(' : '（'}${Math.min(100, Math.round((received / total) * 100))}%${currentUiLocale === 'en' ? ')' : '）'}`
      : '';
    const destination = personalApplications
      ? (currentUiLocale === 'en' ? ', then install to your personal Applications folder' : '，稍后安装到个人“应用程序”文件夹')
      : '';
    const productVersion = formattedProductVersion(progress.version);
    appUpdateControls.status.textContent = currentUiLocale === 'en'
      ? `Downloading ${productVersion} ${suffix}${destination}…`
      : `正在下载 ${productVersion} ${suffix}${destination}…`;
  } else if (progress.state === 'installing') {
    const destination = personalApplications
      ? (currentUiLocale === 'en' ? ' in your personal Applications folder' : '到个人“应用程序”文件夹')
      : '';
    const productVersion = formattedProductVersion(progress.version);
    appUpdateControls.status.textContent = currentUiLocale === 'en'
      ? `${productVersion} verified. Preparing installation${destination}…`
      : `${productVersion} 已校验，正在准备安装${destination}…`;
  }
}

function renderLanguages(languages, selectedId) {
  const select = byId('language-pack');
  select.replaceChildren();
  for (const language of languages) {
    const option = document.createElement('option');
    option.value = language.id;
    option.textContent = `${language.displayName} · ${language.locale}`;
    option.dataset.locale = language.locale;
    option.dataset.characterPackIds = (language.characterPackIds || []).join(',');
    option.selected = language.id === selectedId;
    select.appendChild(option);
  }
}

function renderSoundSelect(selectId, sounds, selectedId) {
  const select = byId(selectId);
  select.replaceChildren();
  for (const sound of sounds) {
    const option = document.createElement('option');
    option.value = sound.id;
    option.dataset.displayName = sound.label;
    option.textContent = uiI18n.localizeSoundName(sound.id, sound.label, currentUiLocale);
    option.selected = sound.id === selectedId;
    select.appendChild(option);
  }
}

function renderCharacters(characters, selectedId) {
  const select = byId('character-pack');
  charactersById = new Map(characters.map((character) => [character.id, character]));
  select.replaceChildren();
  for (const character of characters) {
    const option = document.createElement('option');
    option.value = character.id;
    option.dataset.displayName = character.displayName;
    option.textContent = uiI18n.localizeCharacterName(character.id, character.displayName, currentUiLocale);
    option.dataset.defaultLanguagePack = character.defaultLanguagePack || '';
    option.dataset.maxScale = String(character.maxScale ?? defaultPetScaleMax);
    option.selected = character.id === selectedId;
    select.appendChild(option);
  }
  applyCharacterCopy(select.value);
}

function syncPetScaleLimit(packId, options = {}) {
  const advertisedMax = Number(charactersById.get(packId)?.maxScale);
  const minScale = Number(scaleInput.min) || 0.65;
  const maxScale = Number.isFinite(advertisedMax) && advertisedMax >= minScale
    ? Math.min(defaultPetScaleMax, advertisedMax)
    : defaultPetScaleMax;
  scaleInput.max = String(maxScale);

  if (options.clamp !== false && Number(scaleInput.value) > maxScale) {
    scaleInput.value = String(maxScale);
  }
  scaleOutput.value = `${Math.round(Number(scaleInput.value) * 100)}%`;
}

// --- 捏鱼 (DIY) ----------------------------------------------------------
// Edits live in `diyMap` keyed by character pack, and only reach the pet when
// the form is saved. The preview re-parses the pack's own art every time, so
// a shape preset can replace nodes without ever accumulating.

function currentDiySpec() {
  const packId = byId('character-pack').value;
  if (!diyMap[packId]) diyMap[packId] = diyModel.defaultDiy();
  return diyMap[packId];
}

function formatDiyValue(field, value) {
  return field.kind === 'ratio' ? `${Math.round(value * 100)}%` : `${value > 0 ? '+' : ''}${value}`;
}

function diyControlLabel(part, fallback) {
  const copyKey = {
    body: 'diyBodyLabel',
    fins: 'diyFinsLabel',
    eyes: 'diyEyesLabel',
    mouth: 'diyMouthLabel',
    nose: 'diyNoseLabel',
  }[part];
  return tr((copyKey && activeSettingsCopy?.[copyKey]) || fallback);
}

function diyShapeLabel(part, fallback) {
  const copyKey = {
    body: 'diyBodyShapeLabel',
    fins: 'diyFinsShapeLabel',
  }[part];
  return tr((copyKey && activeSettingsCopy?.[copyKey]) || fallback);
}

function diyPartExists(part) {
  if (!diyArt?.svg) return true;
  const parsed = new DOMParser().parseFromString(diyArt.svg, 'image/svg+xml');
  if (parsed.querySelector('parsererror')) return true;
  const layerKeysByPart = {
    body: ['body'],
    fins: ['finLeft', 'finRight'],
    eyes: ['eyeLeft', 'eyeRight'],
    mouth: ['mouth'],
    nose: ['nose'],
  };
  const layerKeys = layerKeysByPart[part] || [];
  return diyModel.DIY_LAYERS
    .filter((layer) => layerKeys.includes(layer.key))
    .some((layer) => layer.elements.some((selector) => parsed.querySelector(selector)));
}

function buildDiyShapeField(groupName, group, spec) {
  const options = diyModel.listShapeOptions(diyArt && diyArt.diy, groupName);
  if (options.length === 0) return null;

  const label = document.createElement('label');
  label.className = 'field';
  label.append(diyShapeLabel(groupName, group.label));

  const select = document.createElement('select');
  select.dataset.diyShape = groupName;
  for (const option of options) {
    const element = document.createElement('option');
    element.value = option.id;
    element.textContent = tr(option.label);
    select.appendChild(element);
  }
  // An id from another pack won't exist here; fall back to the first preset.
  select.value = options.some((option) => option.id === spec[groupName].shape)
    ? spec[groupName].shape
    : options[0].id;
  spec[groupName].shape = select.value;

  select.addEventListener('change', () => {
    currentDiySpec()[groupName].shape = select.value;
    renderDiyPreview();
  });
  label.appendChild(select);
  return label;
}

function buildDiySlider(part, field, spec) {
  const label = document.createElement('label');
  label.className = 'field range-field';

  const heading = document.createElement('span');
  const name = document.createElement('span');
  name.textContent = tr(field.label);
  const output = document.createElement('output');
  output.textContent = formatDiyValue(field, spec[part][field.key]);
  heading.append(name, output);

  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(field.min);
  input.max = String(field.max);
  input.step = String(field.step);
  input.value = String(spec[part][field.key]);
  input.addEventListener('input', () => {
    const value = Number(input.value);
    currentDiySpec()[part][field.key] = value;
    output.textContent = formatDiyValue(field, value);
    renderDiyPreview();
  });

  label.append(heading, input);
  return label;
}

function renderDiyControls() {
  const container = byId('diy-controls');
  container.replaceChildren();
  const spec = currentDiySpec();

  for (const group of diyModel.DIY_CONTROLS) {
    if (!diyPartExists(group.part)) continue;
    const card = document.createElement('div');
    card.className = 'card diy-group';

    const heading = document.createElement('h3');
    heading.textContent = diyControlLabel(group.part, group.label);
    card.appendChild(heading);

    const shapeGroup = diyModel.SHAPE_GROUPS[group.part];
    if (shapeGroup) {
      const shapeField = buildDiyShapeField(group.part, shapeGroup, spec);
      if (shapeField) card.appendChild(shapeField);
    }

    const stack = document.createElement('div');
    stack.className = 'range-stack';
    for (const field of group.fields) stack.appendChild(buildDiySlider(group.part, field, spec));
    card.appendChild(stack);
    container.appendChild(card);
  }
}

function currentAccessorySpec() {
  const packId = byId('character-pack').value;
  if (!accessoryMap[packId]) accessoryMap[packId] = accessoryModel.defaultAccessories();
  return accessoryMap[packId];
}

// Tuning belongs to the accessory, so a slider always writes into the entry
// for whatever that slot is currently wearing.
function currentTuning(accessoryId) {
  const spec = currentAccessorySpec();
  if (!spec.tuning[accessoryId]) spec.tuning[accessoryId] = accessoryModel.defaultTuning();
  return spec.tuning[accessoryId];
}

function buildAccessorySlider(getAccessoryId, field) {
  const label = document.createElement('label');
  label.className = 'field range-field';

  const heading = document.createElement('span');
  const name = document.createElement('span');
  name.textContent = tr(field.label);
  const output = document.createElement('output');
  heading.append(name, output);

  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(field.min);
  input.max = String(field.max);
  input.step = String(field.step);
  input.addEventListener('input', () => {
    const value = Number(input.value);
    currentTuning(getAccessoryId())[field.key] = value;
    output.textContent = formatDiyValue(field, value);
    renderDiyPreview();
  });

  label.append(heading, input);
  // Re-reads the worn piece's own numbers, so swapping hats swaps the sliders.
  label.syncFromSpec = () => {
    const accessoryId = getAccessoryId();
    const value = accessoryId
      ? accessoryModel.getTuning(currentAccessorySpec(), accessoryId)[field.key]
      : accessoryModel.DEFAULT_TUNING[field.key];
    input.value = String(value);
    output.textContent = formatDiyValue(field, value);
  };
  label.syncFromSpec();
  return label;
}

function renderAccessoryControls() {
  const container = byId('accessory-controls');
  container.replaceChildren();

  const slots = accessoryModel.getCharacterSlots({ accessories: diyArt && diyArt.accessories });
  if (!slots) {
    container.hidden = true;
    return;
  }
  container.hidden = false;

  const heading = document.createElement('h3');
  heading.textContent = activeSettingsCopy?.diyAccessoryTitle || '表情与饰品';
  container.appendChild(heading);

  const spec = currentAccessorySpec();
  for (const slot of accessoryModel.ACCESSORY_SLOTS) {
    if (!slots[slot.key]) continue;
    const characterManifest = {
      id: diyArt.id,
      accessories: diyArt.accessories,
      expressions: diyArt.expressions,
    };

    if (slot.systemAccessoryId) {
      const systemField = document.createElement('div');
      systemField.className = 'field accessory-system-field';
      const systemTitle = document.createElement('strong');
      systemTitle.textContent = currentUiLocale === 'en' ? 'Alarm style and position' : '闹钟样式与位置';
      const systemHint = document.createElement('span');
      systemHint.textContent = currentUiLocale === 'en'
        ? 'The clock appears for alarms and during the final 15 minutes of a quick timer.'
        : '闹钟启用时会出现；快速计时只在最后 15 分钟拿起。';
      const select = document.createElement('select');
      select.dataset.accessorySlot = slot.key;
      const choices = accessoryModel.compatibleAccessories(
        accessoryCatalog,
        characterManifest,
        slot.key,
      );
      for (const item of choices) {
        const option = document.createElement('option');
        option.value = item.id;
        option.textContent = uiI18n.localizeAccessoryName(item.id, item.displayName, currentUiLocale);
        select.appendChild(option);
      }
      const selectedID = choices.some((item) => item.id === spec.equipped[slot.key])
        ? spec.equipped[slot.key]
        : slot.systemAccessoryId;
      select.value = selectedID;
      systemField.append(systemTitle, systemHint, select);
      container.appendChild(systemField);

      const sliders = document.createElement('div');
      sliders.className = 'range-stack accessory-sliders';
      const rebuildSliders = () => {
        sliders.replaceChildren();
        for (const sliderField of accessoryModel.tuningFieldsForAccessory(select.value || slot.systemAccessoryId)) {
          sliders.appendChild(buildAccessorySlider(() => select.value || slot.systemAccessoryId, sliderField));
        }
      };
      rebuildSliders();
      select.addEventListener('change', () => {
        currentAccessorySpec().equipped[slot.key] = select.value || slot.systemAccessoryId;
        rebuildSliders();
        renderDiyPreview();
      });
      container.appendChild(sliders);
      continue;
    }

    const field = document.createElement('label');
    field.className = 'field';
    field.append(tr(slot.label));

    const select = document.createElement('select');
    select.dataset.accessorySlot = slot.key;
    const none = document.createElement('option');
    none.value = '';
    none.textContent = tr(slot.empty);
    select.appendChild(none);
    for (const item of accessoryModel.compatibleAccessories(
      accessoryCatalog,
      characterManifest,
      slot.key,
    )) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = uiI18n.localizeAccessoryName(item.id, item.displayName, currentUiLocale);
      select.appendChild(option);
    }
    const worn = slot.key === 'face'
      ? accessoryModel.resolveFaceId(spec.equipped[slot.key], characterManifest, accessoryCatalog)
      : spec.equipped[slot.key];
    select.value = [...select.options].some((option) => option.value === worn) ? worn : '';
    field.appendChild(select);
    container.appendChild(field);

    // An expression is picked, not fitted, so it gets no sliders at all.
    if (!slot.tunable) {
      select.addEventListener('change', () => {
        currentAccessorySpec().equipped[slot.key] = select.value || null;
        renderDiyPreview();
      });
      continue;
    }

    const sliders = document.createElement('div');
    sliders.className = 'range-stack accessory-sliders';
    for (const sliderField of accessoryModel.ACCESSORY_FIELDS) {
      sliders.appendChild(buildAccessorySlider(() => select.value || null, sliderField));
    }
    // Nudging an empty slot means nothing, so the sliders only appear once
    // something is actually being worn.
    sliders.hidden = !select.value;

    select.addEventListener('change', () => {
      currentAccessorySpec().equipped[slot.key] = select.value || null;
      sliders.hidden = !select.value;
      for (const child of sliders.children) child.syncFromSpec();
      renderDiyPreview();
    });

    container.appendChild(sliders);
  }
}

function renderDiyPreview() {
  const stage = byId('diy-preview');
  if (!diyArt) {
    stage.replaceChildren();
    return;
  }

  const parsed = new DOMParser().parseFromString(diyArt.svg, 'image/svg+xml');
  if (parsed.querySelector('parsererror')) {
    stage.replaceChildren();
    return;
  }

  const safeRoot = accessoryModel.sanitizeSvgTree(parsed.documentElement);
  if (!safeRoot) {
    stage.replaceChildren();
    return;
  }

  const svg = document.importNode(safeRoot, true);
  // Tears only belong to the "被揍" reaction; a resting portrait shouldn't cry.
  svg.querySelectorAll('.tears, .tear').forEach((node) => node.remove());
  stage.replaceChildren(svg);
  // getBBox only reports real numbers once the node is laid out, which is why
  // the SVG goes into the document before the spec is applied.
  diyModel.applyDiyToSvg(svg, currentDiySpec(), { diy: diyArt.diy });
  accessoryModel.applyAccessoriesToSvg(
    svg,
    { id: diyArt.id, accessories: diyArt.accessories, expressions: diyArt.expressions },
    accessoryCatalog,
    accessoryModel.withAccessoryEquipped(
      currentAccessorySpec(),
      'clock',
      currentAccessorySpec().equipped.clock || 'alarm-clock',
    ),
  );
}

async function loadDiy(packId) {
  const request = diyLoadGate.begin(packId);
  const supported = Boolean(charactersById.get(packId)?.diy?.enabled);
  byId('diy-unsupported').hidden = supported;
  byId('diy-workspace').hidden = !supported;
  diyArt = null;
  byId('diy-controls').replaceChildren();
  byId('accessory-controls').replaceChildren();
  byId('diy-preview').replaceChildren();
  if (!supported) {
    return;
  }

  try {
    const art = await window.settingsAPI.getCharacterArt(packId);
    // The selection can change while the art request is in flight. Assign the
    // shared preview state only after proving this is still the newest request.
    if (!diyLoadGate.isCurrent(request, packId) || byId('character-pack').value !== packId) return;
    if (!art || typeof art.svg !== 'string') throw new Error('Character art is unavailable');
    diyArt = art;
    renderDiyControls();
    renderAccessoryControls();
    renderDiyPreview();
  } catch (error) {
    if (!diyLoadGate.isCurrent(request, packId) || byId('character-pack').value !== packId) return;
    diyArt = null;
    const displayName = charactersById.get(packId)?.displayName || packId;
    showStatus(tr('无法加载“{displayName}”的形象预览，请重新选择角色后再试。', { displayName }), true);
    console.error(`Failed to load DIY art for ${packId}:`, error);
  }
}

function renderIntegrationStatus(integrationStatus = {}) {
  currentIntegrationStatus = integrationStatus;
  const labels = currentUiLocale === 'en'
    ? (isWindowsLocal() ? {
      disabled: 'disabled',
      requesting: 'connecting to Classic Outlook…',
      authorized: 'connected · read locally',
      unavailable: 'Classic Outlook unavailable or not installed',
      notDetermined: 'connection not decided',
      denied: 'access denied',
      restricted: 'restricted by the system',
      writeOnly: 'write-only access · cannot read',
      unknown: 'unknown connection state',
      error: 'connection failed · see logs',
    } : {
      disabled: 'disabled',
      requesting: 'requesting calendar permission…',
      authorized: 'authorized · read locally',
      unavailable: 'calendar unavailable',
      notDetermined: 'permission not decided',
      denied: 'permission denied',
      restricted: 'restricted by the system',
      writeOnly: 'write-only permission · cannot read',
      unknown: 'unknown permission state',
      error: 'connection failed · see logs',
    })
    : (isWindowsLocal() ? {
      disabled: '未启用',
      requesting: '正在连接 Classic Outlook…',
      authorized: '已连接，只在本机读取',
      unavailable: 'Classic Outlook 不可用或尚未安装',
      notDetermined: '尚未建立连接',
      denied: '访问被拒绝',
      restricted: '受系统限制',
      writeOnly: '只有写入权限，无法读取',
      unknown: '连接状态未知',
      error: '连接失败，请查看日志',
    } : {
      disabled: '未启用',
      requesting: '正在请求日历权限…',
      authorized: '已授权，只在本机读取',
      unavailable: '日历不可用',
      notDetermined: '尚未决定权限',
      denied: '权限被拒绝',
      restricted: '权限受系统限制',
      writeOnly: '只有写入权限，无法读取',
      unknown: '权限状态未知',
      error: '连接失败，请查看日志',
    });
  const statusName = integrationStatus.calendar || 'disabled';
  const calendarName = isWindowsLocal() ? 'Classic Outlook' : (currentUiLocale === 'en' ? 'Calendar' : '日历');
  byId('calendar-status').textContent = `${calendarName}: ${labels[statusName] || labels.unknown}`;
  const bridgeLabels = currentUiLocale === 'en' ? {
    starting: 'Starting…',
    listening: 'Local receiver ready (platform connection not yet verified)',
    stopped: 'Not started',
    error: 'Failed to start · see logs',
  } : {
    starting: '正在启动…',
    listening: '本地接收器已就绪（不代表平台已连接）',
    stopped: '未启动',
    error: '启动失败，请查看日志',
  };
  const bridgeStatus = integrationStatus.agentBridge || 'stopped';
  byId('agent-bridge-status').textContent = bridgeLabels[bridgeStatus] || bridgeLabels.error;
}

function formatLastEvent(timestamp) {
  if (!timestamp) return currentUiLocale === 'en' ? 'not received yet' : '尚未收到';
  return new Intl.DateTimeFormat(currentUiLocale === 'en' ? 'en' : 'zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

function localizeConnectionDetail(detail) {
  if (currentUiLocale !== 'en') return detail;
  const exact = {
    '正在检测…': 'Checking…',
    '已找到命令行工具': 'Command-line tool found',
    '已打开 Codex App 插件页': 'Codex App plugin page opened',
    '已由真实任务事件确认': 'Confirmed by a real task event',
    '未找到命令行工具': 'Command-line tool not found',
    '检测未完成': 'Check incomplete',
    '尚未确认': 'Not confirmed',
    '已安装并启用': 'Installed and enabled',
    '检测到可升级的旧版': 'Older version can be upgraded',
    '已安装，但被停用': 'Installed but disabled',
    '同名插件来源冲突': 'Same-name plugin source conflict',
    '连接记录陈旧，可以一键修复': 'Stale connection record · one-click repair available',
    '检测或操作失败': 'Check or operation failed',
    '等待安装结果': 'Waiting for installation',
    '等待手动移除': 'Waiting for manual removal',
    '已由真实任务事件确认工作': 'Verified by a real task event',
    '尚未安装': 'Not installed',
    '任务状态接收已暂停': 'Task status reception paused',
    'Hook 已通过真实事件验证': 'Hook verified by a real event',
    '插件已在会话中生效': 'Plugin active in the session',
    '请检查 /hooks 是否已允许': 'Check that the pet is allowed in /hooks',
    '请重新打开 Claude Code 会话': 'Reopen the Claude Code session',
    '请在 /hooks 中允许水滴鱼': 'Allow the pet in /hooks',
    '安装后需要授权': 'Authorization required after installation',
    '安装后需要新会话': 'A new session is required after installation',
    '接收已暂停': 'Reception paused',
    '尚未验证': 'Not verified',
  };
  if (exact[detail]) return exact[detail];
  if (/^已安装 v/.test(detail)) return detail.replace(/^已安装/, 'Installed');
  if (/^检测到旧版 v/.test(detail)) return detail.replace(/^检测到旧版/, 'Older version found');
  if (/^最近收到：/.test(detail)) return detail.replace(/^最近收到：/, 'Last received: ');
  return tr(detail);
}

function setConnectionStep(provider, stage, state, detail) {
  const element = byId(`${provider}-stage-${stage}`);
  element.dataset.state = state;
  element.querySelector('small').textContent = localizeConnectionDetail(detail);
}

function renderAgentIntegration(provider, result) {
  integrationResults[provider] = result;
  const controls = integrationControls[provider];
  const statusElement = byId(`${provider}-install-status`);
  const verdictElement = byId(`${provider}-connection-verdict`);
  const technicalDetails = byId(`${provider}-technical-details`);
  const health = result.health || 'unavailable';
  const operation = integrationOperations.get(provider);
  const blocked = ['conflict', 'error', 'disabled', 'not-installed', 'legacy'].includes(result.state);
  const live = health === 'active' && !blocked && result.receiveEnabled !== false;
  const busy = Boolean(operation) || ['checking', 'opened', 'opened-disconnect', 'terminal-opened'].includes(result.state);
  const managedInstalled = result.state === 'connected'
    || result.state === 'disabled'
    || result.repairable === true
    || (result.state === 'cli-missing' && live);
  const presentedResult = operation
    ? { ...result, operationBusy: true, operation }
    : result;
  const presentation = window.integrationUI.describeAgentIntegration(provider, presentedResult, {
    lastEventLabel: formatLastEvent(result.lastEventAt),
    locale: currentUiLocale,
  });

  if (typeof result.receiveEnabled === 'boolean') {
    setChecked(provider === 'codex' ? 'integration-codex' : 'integration-claude', result.receiveEnabled);
  }

  statusElement.textContent = presentation.summary;
  statusElement.classList.toggle('error', ['error', 'conflict'].includes(result.state) || health === 'test-timeout');
  verdictElement.textContent = presentation.verdict;
  verdictElement.dataset.state = presentation.verdictState;
  byId(`${provider}-next-step`).textContent = presentation.instruction;
  const conflictHelp = result.state === 'conflict'
    ? (currentUiLocale === 'en'
      ? (provider === 'codex'
        ? `Action: remove “${result.pluginId || 'the same-name plugin'}” on the Codex plugin page, then check the connection again.`
        : `Action: remove “${result.pluginId || 'the same-name plugin'}” in Claude Code plugin management, then check the connection again.`)
      : (provider === 'codex'
        ? `处理：在 Codex 插件页面移除“${result.pluginId || '同名插件'}”，然后点“重新检测连接状态”。`
        : `处理：在 Claude Code 插件管理中移除“${result.pluginId || '同名插件'}”，然后点“重新检测连接状态”。`))
    : null;
  technicalDetails.textContent = [
    result.pluginId ? `${currentUiLocale === 'en' ? 'Plugin' : '插件'}：${result.pluginId}` : null,
    result.version ? `${currentUiLocale === 'en' ? 'Version' : '版本'}：${result.version}` : null,
    result.error ? `${currentUiLocale === 'en' ? 'Details' : '详情'}：${result.error}` : null,
    conflictHelp,
  ].filter(Boolean).join(' · ') || (
    currentUiLocale === 'en' ? 'No plugin identifier detected.' : '未检测到插件标识。'
  );

  if (result.state === 'checking') setConnectionStep(provider, 'cli', 'pending', '正在检测…');
  else if (result.cliFound) setConnectionStep(provider, 'cli', 'done', '已找到命令行工具');
  else if (result.state === 'opened' || result.state === 'opened-disconnect') setConnectionStep(provider, 'cli', 'active', '已打开 Codex App 插件页');
  else if (live) setConnectionStep(provider, 'cli', 'done', '已由真实任务事件确认');
  else if (result.state === 'cli-missing') setConnectionStep(provider, 'cli', 'error', '未找到命令行工具');
  else if (result.state === 'error') setConnectionStep(provider, 'cli', 'error', '检测未完成');
  else setConnectionStep(provider, 'cli', 'pending', '尚未确认');

  if (result.state === 'connected') setConnectionStep(provider, 'plugin', 'done', result.version ? `已安装 v${result.version}` : '已安装并启用');
  else if (result.state === 'legacy') setConnectionStep(provider, 'plugin', 'active', result.version ? `检测到旧版 v${result.version}` : '检测到可升级的旧版');
  else if (result.state === 'disabled') setConnectionStep(provider, 'plugin', 'error', '已安装，但被停用');
  else if (result.state === 'conflict') setConnectionStep(provider, 'plugin', 'error', '同名插件来源冲突');
  else if (result.state === 'error') setConnectionStep(
    provider,
    'plugin',
    'error',
    result.repairable ? '连接记录陈旧，可以一键修复' : '检测或操作失败',
  );
  else if (result.state === 'opened' || result.state === 'terminal-opened') setConnectionStep(provider, 'plugin', 'active', '等待安装结果');
  else if (result.state === 'opened-disconnect') setConnectionStep(provider, 'plugin', 'active', '等待手动移除');
  else if (live) setConnectionStep(provider, 'plugin', 'done', '已由真实任务事件确认工作');
  else setConnectionStep(provider, 'plugin', 'pending', '尚未安装');

  if (result.receiveEnabled === false) {
    setConnectionStep(provider, 'trust', 'pending', '任务状态接收已暂停');
  } else if (live) {
    setConnectionStep(provider, 'trust', 'done', provider === 'codex' ? 'Hook 已通过真实事件验证' : '插件已在会话中生效');
  } else if (health === 'test-timeout') {
    setConnectionStep(provider, 'trust', 'error', provider === 'codex' ? '请检查 /hooks 是否已允许' : '请重新打开 Claude Code 会话');
  } else if (result.state === 'connected' || health === 'awaiting-event') {
    setConnectionStep(provider, 'trust', 'active', provider === 'codex' ? '请在 /hooks 中允许水滴鱼' : '请重新打开 Claude Code 会话');
  } else {
    setConnectionStep(provider, 'trust', 'pending', provider === 'codex' ? '安装后需要授权' : '安装后需要新会话');
  }

  if (result.receiveEnabled === false) setConnectionStep(provider, 'live', 'pending', '接收已暂停');
  else if (live) setConnectionStep(provider, 'live', 'done', `最近收到：${formatLastEvent(result.lastEventAt)}`);
  else if (health === 'awaiting-event') setConnectionStep(provider, 'live', 'active', '请触发一条真实任务状态');
  else if (health === 'test-timeout') setConnectionStep(provider, 'live', 'error', '60 秒内没有收到状态');
  else setConnectionStep(provider, 'live', 'pending', '尚未验证');

  const cannotUseClaudeCli = provider === 'claude' && result.cliFound === false;
  controls.primary.textContent = presentation.primary.label;
  controls.primary.dataset.action = presentation.primary.action;
  controls.primary.dataset.state = presentation.verdictState;
  controls.primary.disabled = presentation.primary.disabled;
  controls.repair.disabled = busy || !managedInstalled || cannotUseClaudeCli;
  controls.disconnect.disabled = busy || !managedInstalled || cannotUseClaudeCli;
}

async function refreshAgentIntegration(provider) {
  try {
    const result = await window.settingsAPI.getAgentIntegration(provider);
    renderAgentIntegration(provider, result);
    return result;
  } catch (error) {
    const result = { state: 'error', error: error.message };
    renderAgentIntegration(provider, result);
    return result;
  }
}

async function refreshAgentIntegrations() {
  byId('refresh-integrations').disabled = true;
  for (const provider of agentProviders) {
    if (!integrationOperations.has(provider)) renderAgentIntegration(provider, { state: 'checking' });
  }
  await Promise.allSettled(agentProviders.map(refreshAgentIntegration));
  byId('refresh-integrations').disabled = integrationOperations.size > 0;
}

async function pollTerminalOperation(provider, operation) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const result = await refreshAgentIntegration(provider);
    if (result.state === 'error' && (!result.repairable || result.operationFailed)) {
      showStatus(tr('连接操作失败：{message}', { message: result.error }), true);
      return;
    }
    if (operation === 'disconnect' && result.state === 'not-installed') {
      showStatus(tr('已经断开。重新打开 Claude Code 会话后生效。'));
      return;
    }
    if (operation !== 'disconnect' && result.state === 'connected') {
      await testAgentIntegration(provider);
      return;
    }
  }
  showStatus(tr('暂时没有检测到结果。请查看 Terminal 中的信息，再点“重新检测连接状态”。'), true);
}

async function manageAgentIntegration(provider, forceRepair = false) {
  if (integrationOperations.has(provider)) return;
  const current = integrationResults[provider] || {};
  const repair = forceRepair;
  const operation = current.state === 'legacy' ? 'migrate' : repair ? 'repair' : 'install';
  integrationOperations.set(provider, operation);
  byId('refresh-integrations').disabled = true;
  renderAgentIntegration(provider, current);
  try {
    const result = repair
      ? await window.settingsAPI.repairAgentIntegration(provider)
      : await window.settingsAPI.installAgentIntegration(provider);
    renderAgentIntegration(provider, result);
    if (result.state === 'opened') {
      showStatus(tr('已打开 Codex 插件页。确认安装后，新开任务并在 /hooks 中审查这个 Hook。'));
      return;
    }
    if (result.state === 'terminal-opened') {
      showStatus(result.operation === 'migrate'
        ? tr('已在 Terminal 中开始升级 Claude Code 旧版插件，完成后这里会自动更新。')
        : tr('已在 Terminal 中开始操作 Claude Code，完成后这里会自动更新。'));
      await pollTerminalOperation(provider, result.operation);
      return;
    }
    await testAgentIntegration(provider);
  } catch (error) {
    renderAgentIntegration(provider, { ...current, state: 'error', error: error.message });
    showStatus(tr('连接失败：{message}', { message: error.message }), true);
  } finally {
    integrationOperations.delete(provider);
    byId('refresh-integrations').disabled = integrationOperations.size > 0;
    renderAgentIntegration(provider, integrationResults[provider] || current);
  }
}

async function disconnectAgentIntegration(provider) {
  if (integrationOperations.has(provider)) return;
  const name = provider === 'codex' ? 'Codex' : 'Claude Code';
  if (!window.confirm(tr('断开水滴鱼与 {name} 的状态连接？', { name }))) return;
  const current = integrationResults[provider] || {};
  integrationOperations.set(provider, 'disconnect');
  byId('refresh-integrations').disabled = true;
  renderAgentIntegration(provider, current);
  try {
    const result = await window.settingsAPI.disconnectAgentIntegration(provider);
    renderAgentIntegration(provider, result);
    if (result.state === 'opened-disconnect') {
      showStatus(tr('已打开 Codex 插件页。此环境没有 Codex CLI，请在页面里移除水滴鱼插件。'));
      return;
    }
    if (result.state === 'terminal-opened') {
      showStatus(tr('已在 Terminal 中开始断开 Claude Code，完成后这里会自动更新。'));
      await pollTerminalOperation(provider, 'disconnect');
      return;
    }
    showStatus(tr('已经断开 {name}。', { name }));
    await refreshAgentIntegration(provider);
  } catch (error) {
    renderAgentIntegration(provider, { ...current, state: 'error', error: error.message });
    showStatus(tr('断开失败：{message}', { message: error.message }), true);
  } finally {
    integrationOperations.delete(provider);
    byId('refresh-integrations').disabled = integrationOperations.size > 0;
    renderAgentIntegration(provider, integrationResults[provider] || current);
  }
}

async function testAgentIntegration(provider) {
  try {
    const result = await window.settingsAPI.testAgentIntegration(provider);
    renderAgentIntegration(provider, result);
    showStatus(provider === 'codex'
      ? tr('等待真实状态：请新开或继续一个 Codex 任务，并确认 /hooks 已信任。')
      : tr('等待真实状态：请在新开的 Claude Code 会话里提交一条任务。'));
    clearTimeout(connectionTestTimers[provider]);
    connectionTestTimers[provider] = setTimeout(() => refreshAgentIntegration(provider), 61000);
    return result;
  } catch (error) {
    showStatus(tr('测试失败：{message}', { message: error.message }), true);
    return null;
  }
}

async function runPrimaryAgentAction(provider) {
  const controls = integrationControls[provider];
  switch (controls.primary.dataset.action) {
    case 'manage':
      await manageAgentIntegration(provider);
      break;
    case 'update':
      await manageAgentIntegration(provider, true);
      break;
    case 'verify':
      await testAgentIntegration(provider);
      break;
    case 'refresh':
      renderAgentIntegration(provider, { state: 'checking' });
      await refreshAgentIntegration(provider);
      break;
    case 'enable': {
      try {
        const result = await window.settingsAPI.setAgentIntegrationReceiving(provider, true);
        renderAgentIntegration(provider, result);
        showStatus(tr('已经恢复接收任务状态。现在可以开始验证连接。'));
      } catch (error) {
        showStatus(tr('恢复接收失败：{message}', { message: error.message }), true);
      }
      break;
    }
    case 'details':
      controls.details.open = true;
      controls.details.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      showStatus(tr('处理原因已经展开；水滴鱼没有自动删除任何插件。'));
      break;
    default:
      break;
  }
}

function renderConfig(config, characters, languages, sounds, accessories) {
  currentUiLocale = uiI18n.normalizeLocale(config.ui?.locale);
  uiI18n.applyDocument(document, currentUiLocale);
  setValue('ui-locale', currentUiLocale);
  document.querySelectorAll('input[name="workday"]').forEach((input) => {
    input.checked = config.schedule.workdays.includes(Number(input.value));
  });
  setValue('lunch-time', config.schedule.lunchTime);
  setValue('off-work-time', config.schedule.offWorkTime);
  setChecked('lunch-reminder', config.schedule.lunchReminder);
  setChecked('off-work-reminder', config.schedule.offWorkReminder);
  setChecked('half-hour-reminders', config.schedule.halfHourReminders);
  setChecked('workday-greeting-enabled', config.greetings.workday.enabled);
  setValue('workday-greeting-start', config.greetings.workday.start);
  setValue('workday-greeting-end', config.greetings.workday.end);
  setChecked('dayoff-greeting-enabled', config.greetings.dayOff.enabled);
  setValue('dayoff-greeting-start', config.greetings.dayOff.start);
  setValue('dayoff-greeting-end', config.greetings.dayOff.end);
  setChecked('quiet-enabled', config.quietHours.enabled);
  setValue('quiet-start', config.quietHours.start);
  setValue('quiet-end', config.quietHours.end);
  renderCharacters(characters, config.pet.characterPackId);
  renderLanguages(languages, config.language.packId);
  setValue('idle-min', config.language.idleMinMinutes);
  setValue('idle-max', config.language.idleMaxMinutes);
  setChecked('idle-enabled', config.language.idleEnabled);
  setChecked('rare-enabled', config.language.rareEnabled);
  setChecked('category-schedule', config.language.categories.schedule);
  setChecked('category-system', config.language.categories.system);
  setChecked('category-calendar', config.language.categories.calendar);
  setChecked('category-agents', config.language.categories.agents);
  setChecked('category-clock', config.language.categories.clock);
  setValue('pet-speed', config.pet.speed);
  speedOutput.value = `${config.pet.speed.toFixed(2)}×`;
  syncPetScaleLimit(config.pet.characterPackId, { clamp: false });
  setValue('pet-scale', config.pet.scale);
  syncPetScaleLimit(config.pet.characterPackId);
  setValue('pet-move-axis', config.pet.moveAxis || 'horizontal');
  setChecked('roam-with-tasks', config.pet.roamWhenTasks !== false);
  setChecked('roam-without-tasks', config.pet.roamWhenNoTasks);
  setChecked('flip-on-bounce', config.pet.flipOnBounce !== false);
  setChecked('launch-at-login', config.startup.launchAtLogin);
  setChecked('performance-panel-enabled', config.performance?.panelEnabled === true);
  setValue('performance-panel-side', config.performance?.panelSide || 'left');
  setValue('performance-panel-vertical', config.performance?.panelVerticalPosition ?? 0.5);
  byId('performance-panel-vertical-output').value = `${Math.round((config.performance?.panelVerticalPosition ?? 0.5) * 100)}%`;
  setValue('performance-panel-distance', config.performance?.panelDistance ?? 6);
  byId('performance-panel-distance-output').value = `${config.performance?.panelDistance ?? 6}px`;
  setChecked('performance-auto-quit-enabled', config.performance?.autoQuitEnabled === true);
  setValue('performance-memory-limit', config.performance?.memoryLimitMb || 1024);
  setChecked('integration-codex', config.integrations.codex);
  setChecked('integration-claude', config.integrations.claudeCode);
  setChecked('integration-calendar', config.integrations.calendar);
  setChecked('privacy-task-titles', config.privacy.includeTaskTitles);
  setChecked('privacy-calendar-titles', config.privacy.includeCalendarTitles);
  const needsInputSound = config.sound?.needsInput || { enabled: true, soundId: 'Ping' };
  const taskCompleteSound = config.sound?.taskComplete || { enabled: true, soundId: '' };
  renderSoundSelect('sound-needs-input-id', sounds || [], needsInputSound.soundId);
  renderSoundSelect('sound-task-complete-id', sounds || [], taskCompleteSound.soundId);
  setChecked('sound-needs-input-enabled', needsInputSound.enabled);
  setChecked('sound-task-complete-enabled', taskCompleteSound.enabled);
  diyMap = JSON.parse(JSON.stringify(config.pet.customization || {}));
  accessoryMap = JSON.parse(JSON.stringify(config.pet.accessories || {}));
  accessoryCatalog = Array.isArray(accessories) ? accessories : accessoryCatalog;
  loadDiy(config.pet.characterPackId);
  syncDependentControls();
  updateFormValidity();
  applyPlatformCopy();
}

function readConfig() {
  return {
    version: 1,
    ui: {
      locale: byId('ui-locale').value,
    },
    schedule: {
      workdays: [...document.querySelectorAll('input[name="workday"]:checked')].map((input) => Number(input.value)),
      lunchTime: byId('lunch-time').value,
      offWorkTime: byId('off-work-time').value,
      lunchReminder: byId('lunch-reminder').checked,
      offWorkReminder: byId('off-work-reminder').checked,
      halfHourReminders: byId('half-hour-reminders').checked,
    },
    greetings: {
      workday: {
        enabled: byId('workday-greeting-enabled').checked,
        start: byId('workday-greeting-start').value || '07:00',
        end: byId('workday-greeting-end').value || '11:00',
      },
      dayOff: {
        enabled: byId('dayoff-greeting-enabled').checked,
        start: byId('dayoff-greeting-start').value || '07:00',
        end: byId('dayoff-greeting-end').value || '18:00',
      },
    },
    quietHours: {
      enabled: byId('quiet-enabled').checked,
      start: byId('quiet-start').value || '22:30',
      end: byId('quiet-end').value || '08:30',
    },
    language: {
      packId: byId('language-pack').value,
      idleEnabled: byId('idle-enabled').checked,
      rareEnabled: byId('rare-enabled').checked,
      idleMinMinutes: Number(byId('idle-min').value || 12),
      idleMaxMinutes: Number(byId('idle-max').value || 35),
      categories: {
        schedule: byId('category-schedule').checked,
        system: byId('category-system').checked,
        calendar: byId('category-calendar').checked,
        agents: byId('category-agents').checked,
        clock: byId('category-clock').checked,
      },
    },
    pet: {
      characterPackId: byId('character-pack').value,
      speed: Number(speedInput.value),
      scale: Number(scaleInput.value),
      roamWhenTasks: byId('roam-with-tasks').checked,
      roamWhenNoTasks: byId('roam-without-tasks').checked,
      flipOnBounce: byId('flip-on-bounce').checked,
      moveAxis: byId('pet-move-axis').value,
      customization: diyMap,
      accessories: accessoryMap,
    },
    startup: {
      launchAtLogin: byId('launch-at-login').checked,
    },
    performance: {
      panelEnabled: byId('performance-panel-enabled').checked,
      autoQuitEnabled: byId('performance-auto-quit-enabled').checked,
      memoryLimitMb: Number(byId('performance-memory-limit').value || 1024),
      panelSide: byId('performance-panel-side').value,
      panelVerticalPosition: Number(byId('performance-panel-vertical').value || 0.5),
      panelDistance: Number(byId('performance-panel-distance').value || 6),
    },
    integrations: {
      codex: byId('integration-codex').checked,
      claudeCode: byId('integration-claude').checked,
      calendar: byId('integration-calendar').checked,
    },
    privacy: {
      includeTaskTitles: byId('privacy-task-titles').checked,
      includeCalendarTitles: byId('privacy-calendar-titles').checked,
    },
    sound: {
      needsInput: {
        enabled: byId('sound-needs-input-enabled').checked,
        soundId: byId('sound-needs-input-id').value,
      },
      taskComplete: {
        enabled: byId('sound-task-complete-enabled').checked,
        soundId: byId('sound-task-complete-id').value,
      },
    },
  };
}

speedInput.addEventListener('input', () => {
  speedOutput.value = `${Number(speedInput.value).toFixed(2)}×`;
});

scaleInput.addEventListener('input', () => {
  scaleOutput.value = `${Math.round(Number(scaleInput.value) * 100)}%`;
});

for (const tab of panelTabs) {
  tab.addEventListener('click', () => activatePanel(tab.dataset.panel));
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const current = panelTabs.indexOf(tab);
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? panelTabs.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + panelTabs.length) % panelTabs.length;
    activatePanel(panelTabs[nextIndex].dataset.panel, { focus: true });
  });
}

for (const toggleId of ['workday-greeting-enabled', 'dayoff-greeting-enabled', 'quiet-enabled', 'idle-enabled', 'sound-needs-input-enabled', 'sound-task-complete-enabled', 'performance-panel-enabled', 'performance-auto-quit-enabled']) {
  byId(toggleId).addEventListener('change', syncDependentControls);
}

byId('performance-panel-vertical').addEventListener('input', (event) => {
  byId('performance-panel-vertical-output').value = `${Math.round(Number(event.target.value) * 100)}%`;
});

byId('performance-panel-distance').addEventListener('input', (event) => {
  byId('performance-panel-distance-output').value = `${Number(event.target.value)}px`;
});

document.querySelectorAll('.sound-preview-button').forEach((button) => {
  button.addEventListener('click', async () => {
    const soundId = byId(button.dataset.soundSelect).value;
    if (!soundId) return;
    button.disabled = true;
    try {
      await window.settingsAPI.previewSound(soundId);
    } finally {
      setTimeout(() => { button.disabled = false; }, 350);
    }
  });
});

appUpdateControls.check.addEventListener('click', checkAppUpdate);
appUpdateControls.install.addEventListener('click', installAppUpdate);

for (const inputId of [
  'workday-greeting-start',
  'workday-greeting-end',
  'dayoff-greeting-start',
  'dayoff-greeting-end',
  'idle-min',
  'idle-max',
]) {
  byId(inputId).addEventListener('input', updateFormValidity);
}

byId('character-pack').addEventListener('change', (event) => {
  const currentSpeechLocale = byId('language-pack').selectedOptions[0]?.dataset.locale;
  const matchingLanguage = [...byId('language-pack').options].find((option) => (
    option.dataset.locale === currentSpeechLocale
    && option.dataset.characterPackIds.split(',').includes(event.target.value)
  ));
  const languagePackId = matchingLanguage?.value
    || event.target.selectedOptions[0]?.dataset.defaultLanguagePack;
  if (languagePackId && [...byId('language-pack').options].some((option) => option.value === languagePackId)) {
    setValue('language-pack', languagePackId);
  }
  syncPetScaleLimit(event.target.value);
  applyCharacterCopy(event.target.value);
  loadDiy(event.target.value);
});

byId('ui-locale').addEventListener('change', (event) => {
  applyUiLocale(event.target.value);
});

byId('diy-reset').addEventListener('click', () => {
  const packId = byId('character-pack').value;
  diyMap[packId] = diyModel.defaultDiy();
  accessoryMap[packId] = accessoryModel.defaultAccessories();
  renderDiyControls();
  renderAccessoryControls();
  renderDiyPreview();
});

for (const provider of agentProviders) {
  integrationControls[provider].primary.addEventListener('click', () => runPrimaryAgentAction(provider));
  integrationControls[provider].repair.addEventListener('click', () => manageAgentIntegration(provider, true));
  integrationControls[provider].disconnect.addEventListener('click', () => disconnectAgentIntegration(provider));
}
byId('refresh-integrations').addEventListener('click', refreshAgentIntegrations);
openClockButton.addEventListener('click', async () => {
  try {
    await window.settingsAPI.openClock();
  } catch (error) {
    showStatus(tr('无法打开闹钟与计时器：{message}', { message: error.message }), true);
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!validateVisibleForm()) {
    showStatus(tr('有一项时间设置需要修改。'), true);
    return;
  }
  setBusy(true);
  try {
    const result = await window.settingsAPI.save(readConfig());
    setRuntimePlatform(result.platform);
    renderAppVersion(result.appVersion);
    renderConfig(result.config, result.characters, result.languages, result.taskCompleteSounds, result.accessories);
    renderIntegrationStatus(result.integrationStatus);
    refreshAgentIntegrations();
    showStatus(activeSettingsCopy?.savedStatus || tr('已保存。'));
  } catch (error) {
    showStatus(tr('保存失败：{message}', { message: error.message }), true);
  } finally {
    setBusy(false);
  }
});

resetButton.addEventListener('click', async () => {
  if (!window.confirm(tr('恢复所有默认设置？'))) return;
  setBusy(true);
  try {
    const result = await window.settingsAPI.reset();
    setRuntimePlatform(result.platform);
    renderAppVersion(result.appVersion);
    renderConfig(result.config, result.characters, result.languages, result.taskCompleteSounds, result.accessories);
    renderIntegrationStatus(result.integrationStatus);
    showStatus(activeSettingsCopy?.resetStatus || tr('已经恢复默认。'));
  } catch (error) {
    showStatus(tr('恢复失败：{message}', { message: error.message }), true);
  } finally {
    setBusy(false);
  }
});

window.settingsAPI.load()
  .then((result) => {
    setRuntimePlatform(result.platform);
    renderConfig(result.config, result.characters, result.languages, result.taskCompleteSounds, result.accessories);
    renderAppVersion(result.appVersion);
    renderAppUpdate({ state: 'idle', currentVersion: result.appVersion });
    renderIntegrationStatus(result.integrationStatus);
    refreshAgentIntegrations();
    if (result.warning) showStatus(result.warning, true);
  })
  .catch((error) => showStatus(tr('读取设置失败：{message}', { message: error.message }), true));

window.settingsAPI.onIntegrationStatus((integrationStatus) => renderIntegrationStatus(integrationStatus));
window.settingsAPI.onAppUpdateProgress(renderAppUpdateProgress);
window.settingsAPI.onAgentConnectionHealth((health) => {
  const current = integrationResults[health.provider] || { state: 'checking' };
  const testPassed = current.health === 'awaiting-event' && health.health === 'active';
  refreshAgentIntegration(health.provider).then((result) => {
    const usable = result.state === 'connected' || result.state === 'cli-missing';
    if (testPassed && usable && result.receiveEnabled !== false) {
      showStatus(tr('连接测试通过。鱼已经收到真实任务状态。'));
    }
  });
});
window.settingsAPI.onSettingChanged((setting) => {
  if (setting?.path === 'pet.roamWhenTasks' && typeof setting.value === 'boolean') {
    setChecked('roam-with-tasks', setting.value);
  }
  if (setting?.path === 'pet.roamWhenNoTasks' && typeof setting.value === 'boolean') {
    setChecked('roam-without-tasks', setting.value);
  }
  if (setting?.path === 'performance.panelEnabled' && typeof setting.value === 'boolean') {
    setChecked('performance-panel-enabled', setting.value);
  }
  if (setting?.path === 'startup.launchAtLogin' && typeof setting.value === 'boolean') {
    setChecked('launch-at-login', setting.value);
  }
});
