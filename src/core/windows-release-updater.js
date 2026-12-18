const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn: spawnChildProcess } = require('child_process');
const {
  MAX_RELEASE_ASSET_BYTES,
  REPOSITORY,
  compareVersions,
  normalizeVersion,
  parseSha256Digest,
} = require('./github-release-updater');

const WINDOWS_UPDATE_CHANNEL = 'windows-local';
const WINDOWS_UPDATE_ARCHITECTURE = 'x64';
const WINDOWS_MANIFEST_ASSET_NAME = 'blobfish-windows-latest.json';
const WINDOWS_MANIFEST_URL = `https://github.com/${REPOSITORY}/releases/latest/download/${WINDOWS_MANIFEST_ASSET_NAME}`;
const WINDOWS_STAGING_PREFIX = 'release-windows-';
const WINDOWS_USER_AGENT_PRODUCT = 'blobfish-desktop-pet-windows-local';

function assertWindowsArchitecture(architecture) {
  if (architecture !== WINDOWS_UPDATE_ARCHITECTURE) {
    throw new Error('Windows 本地版自动更新仅支持 x64 安装包');
  }
  return architecture;
}

function expectedWindowsInstallerName(version, architecture = WINDOWS_UPDATE_ARCHITECTURE) {
  const normalizedVersion = normalizeVersion(version);
  if (!normalizedVersion) throw new Error('Windows 更新版本格式无效');
  assertWindowsArchitecture(architecture);
  return `Blobfish-Windows-Local-${normalizedVersion}-${architecture}-Setup.exe`;
}

function windowsAssetDownloadUrl(version, assetName) {
  const normalizedVersion = normalizeVersion(version);
  if (!normalizedVersion) throw new Error('Windows 更新版本格式无效');
  if (assetName !== expectedWindowsInstallerName(normalizedVersion)) {
    throw new Error('Windows 安装包名称无效');
  }
  return `https://github.com/${REPOSITORY}/releases/download/v${normalizedVersion}/${encodeURIComponent(assetName)}`;
}

function buildWindowsGitHubUserAgent(version) {
  return `${WINDOWS_USER_AGENT_PRODUCT}/${normalizeVersion(version) || 'unknown'} (Windows updater)`;
}

function isExpectedWindowsAssetUrl(value, version, assetName) {
  try {
    const url = new URL(value);
    const allowedPaths = new Set([
      `/${REPOSITORY}/releases/download/v${version}/${assetName}`,
      `/${REPOSITORY}/releases/latest/download/${assetName}`,
    ]);
    return url.protocol === 'https:'
      && url.hostname === 'github.com'
      && !url.username
      && !url.password
      && !url.port
      && !url.search
      && !url.hash
      && allowedPaths.has(url.pathname);
  } catch {
    return false;
  }
}

function validateReleasePageUrl(value, version) {
  if (value === undefined || value === null) return null;
  try {
    const url = new URL(value);
    const allowedPaths = new Set([
      `/${REPOSITORY}/releases/tag/v${version}`,
      `/${REPOSITORY}/releases/tag/${version}`,
    ]);
    if (url.protocol !== 'https:'
      || url.hostname !== 'github.com'
      || url.username
      || url.password
      || url.port
      || url.search
      || url.hash
      || !allowedPaths.has(url.pathname)) {
      throw new Error('invalid');
    }
    return url.toString();
  } catch {
    throw new Error('Windows 更新发布页地址无效');
  }
}

function normalizeWindowsAsset(rawAsset, { version, architecture }) {
  if (!rawAsset || typeof rawAsset !== 'object' || Array.isArray(rawAsset)) {
    throw new Error(`Windows ${architecture} 安装包缺失`);
  }
  const expectedName = expectedWindowsInstallerName(version, architecture);
  if (rawAsset.name !== expectedName) {
    throw new Error('Windows 更新安装包名称无效');
  }
  if (rawAsset.type !== undefined && rawAsset.type !== 'nsis') {
    throw new Error('Windows 更新必须使用 NSIS 安装包');
  }
  if (!Number.isSafeInteger(rawAsset.size)
    || rawAsset.size <= 0
    || rawAsset.size > MAX_RELEASE_ASSET_BYTES) {
    throw new Error('Windows 更新安装包大小异常');
  }
  const digest = parseSha256Digest(rawAsset.digest)
    || (/^[a-f0-9]{64}$/i.test(String(rawAsset.digest || '').trim())
      ? String(rawAsset.digest).trim().toLowerCase()
      : null);
  if (!digest) throw new Error('Windows 更新安装包缺少 SHA-256 校验信息');
  const url = rawAsset.url || rawAsset.browser_download_url || windowsAssetDownloadUrl(version, expectedName);
  if (!isExpectedWindowsAssetUrl(url, version, expectedName)) {
    throw new Error('Windows 更新安装包下载地址无效');
  }

  return Object.freeze({
    type: 'nsis',
    name: expectedName,
    url,
    size: rawAsset.size,
    digest,
  });
}

function versionDecision(versionValue, options) {
  const version = normalizeVersion(versionValue);
  if (!version) throw new Error('Windows 更新版本格式无效');
  const currentVersion = normalizeVersion(options?.currentVersion);
  if (!currentVersion) throw new Error('当前 Windows 应用版本格式无效');
  const architecture = assertWindowsArchitecture(options?.architecture || WINDOWS_UPDATE_ARCHITECTURE);
  const comparison = compareVersions(version, currentVersion);
  if (comparison === null) throw new Error('无法比较 Windows 应用版本');
  return { version, currentVersion, architecture, comparison };
}

function availableWindowsUpdate({ version, currentVersion, architecture, publishedAt, releaseUrl, asset }) {
  return Object.freeze({
    state: 'available',
    channel: WINDOWS_UPDATE_CHANNEL,
    version,
    currentVersion,
    architecture,
    publishedAt: typeof publishedAt === 'string' ? publishedAt : null,
    releaseUrl: validateReleasePageUrl(releaseUrl, version),
    asset,
  });
}

function selectWindowsManifestUpdate(manifest, options) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Windows GitHub 更新清单无效');
  }
  if (manifest.channel !== WINDOWS_UPDATE_CHANNEL) throw new Error('Windows GitHub 更新频道不匹配');
  if (manifest.repository !== REPOSITORY) throw new Error('Windows GitHub 更新清单来源不匹配');
  const decision = versionDecision(manifest.version || manifest.tag_name, options);
  if (decision.comparison <= 0) {
    return Object.freeze({
      state: 'up-to-date',
      channel: WINDOWS_UPDATE_CHANNEL,
      currentVersion: decision.currentVersion,
      version: decision.version,
    });
  }
  const asset = normalizeWindowsAsset(manifest.assets?.[decision.architecture], decision);
  return availableWindowsUpdate({
    ...decision,
    publishedAt: manifest.publishedAt,
    releaseUrl: manifest.releaseUrl,
    asset,
  });
}

function selectWindowsReleaseUpdate(release, options) {
  if (!release || typeof release !== 'object' || Array.isArray(release)) {
    throw new Error('GitHub 返回的 Windows 版本信息无效');
  }
  if (release.draft || release.prerelease) throw new Error('GitHub 尚未发布可安装的 Windows 正式版');
  const decision = versionDecision(release.tag_name, options);
  if (decision.comparison <= 0) {
    return Object.freeze({
      state: 'up-to-date',
      channel: WINDOWS_UPDATE_CHANNEL,
      currentVersion: decision.currentVersion,
      version: decision.version,
    });
  }
  const expectedName = expectedWindowsInstallerName(decision.version, decision.architecture);
  const rawAsset = Array.isArray(release.assets)
    ? release.assets.find((candidate) => candidate?.name === expectedName)
    : null;
  const asset = normalizeWindowsAsset(rawAsset, decision);
  return availableWindowsUpdate({
    ...decision,
    publishedAt: release.published_at,
    releaseUrl: release.html_url,
    asset,
  });
}

function assertCanonicalAbsolutePath(value, label) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || path.resolve(value) !== value) {
    throw new Error(`${label}必须是规范绝对路径`);
  }
  return value;
}

function createWindowsUpdateStaging(updateRoot, options = {}) {
  const fileSystem = options.fileSystem || fs;
  const root = assertCanonicalAbsolutePath(updateRoot, 'Windows 更新暂存根目录');
  fileSystem.mkdirSync(root, { recursive: true, mode: 0o700 });
  const rootStat = fileSystem.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error('Windows 更新暂存根目录不安全');
  }
  const stagingDirectory = fileSystem.mkdtempSync(path.join(root, WINDOWS_STAGING_PREFIX));
  const stagingStat = fileSystem.lstatSync(stagingDirectory);
  if (!stagingStat.isDirectory()
    || stagingStat.isSymbolicLink()
    || path.dirname(stagingDirectory) !== root
    || !path.basename(stagingDirectory).startsWith(WINDOWS_STAGING_PREFIX)) {
    throw new Error('Windows 更新暂存目录不安全');
  }
  return stagingDirectory;
}

function validateAvailableUpdate(update) {
  if (!update || update.state !== 'available' || update.channel !== WINDOWS_UPDATE_CHANNEL) {
    throw new Error('没有可下载的 Windows 更新');
  }
  const version = normalizeVersion(update.version);
  const architecture = assertWindowsArchitecture(update.architecture);
  if (!version) throw new Error('Windows 更新版本格式无效');
  return Object.freeze({
    ...update,
    version,
    architecture,
    asset: normalizeWindowsAsset(update.asset, { version, architecture }),
  });
}

async function writeAll(fileHandle, value) {
  const buffer = Buffer.isBuffer(value)
    ? value
    : Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  let offset = 0;
  while (offset < buffer.length) {
    const { bytesWritten } = await fileHandle.write(buffer, offset, buffer.length - offset, null);
    if (bytesWritten <= 0) throw new Error('无法写入 Windows 更新安装包');
    offset += bytesWritten;
  }
}

function removeOwnedStaging(stagingDirectory, updateRoot, fileSystem = fs) {
  try {
    if (path.dirname(stagingDirectory) !== updateRoot
      || !path.basename(stagingDirectory).startsWith(WINDOWS_STAGING_PREFIX)) return;
    const stat = fileSystem.lstatSync(stagingDirectory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return;
    fileSystem.rmSync(stagingDirectory, { recursive: true, force: true, maxRetries: 2, retryDelay: 50 });
  } catch {}
}

async function downloadWindowsInstaller(update, options = {}) {
  const normalizedUpdate = validateAvailableUpdate(update);
  const updateRoot = assertCanonicalAbsolutePath(options.updateRoot, 'Windows 更新暂存根目录');
  const fetch = options.fetch;
  if (typeof fetch !== 'function') throw new TypeError('Windows 更新下载方式无效');
  const fileSystem = options.fileSystem || fs;
  const response = await fetch(normalizedUpdate.asset.url, {
    headers: { 'User-Agent': buildWindowsGitHubUserAgent(normalizedUpdate.currentVersion) },
    signal: options.signal,
  });
  if (!response?.ok || !response.body || typeof response.body.getReader !== 'function') {
    throw new Error(`Windows 安装包下载失败（${response?.status || 0}）`);
  }
  const declaredLength = response.headers?.get?.('content-length');
  if (declaredLength !== null && declaredLength !== undefined && declaredLength !== '') {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength !== normalizedUpdate.asset.size) {
      throw new Error('Windows 安装包的 HTTP 大小与发布清单不一致');
    }
  }

  const stagingDirectory = createWindowsUpdateStaging(updateRoot, { fileSystem });
  const installerPath = path.join(stagingDirectory, normalizedUpdate.asset.name);
  const partialPath = `${installerPath}.download`;
  let fileHandle;
  const checksum = crypto.createHash('sha256');
  const reader = response.body.getReader();
  let received = 0;
  try {
    fileHandle = await fileSystem.promises.open(partialPath, 'wx', 0o600);
    while (true) {
      if (options.signal?.aborted) throw options.signal.reason || new Error('Windows 更新下载已取消');
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      received += value.byteLength;
      if (received > normalizedUpdate.asset.size) {
        throw new Error('Windows 安装包超过发布清单声明的大小');
      }
      checksum.update(value);
      await writeAll(fileHandle, value);
      options.onProgress?.({ received, total: normalizedUpdate.asset.size });
    }
    await fileHandle.sync();
    await fileHandle.close();
    fileHandle = null;
    if (received !== normalizedUpdate.asset.size) {
      throw new Error('Windows 安装包大小与发布清单不一致');
    }
    if (checksum.digest('hex') !== normalizedUpdate.asset.digest) {
      throw new Error('Windows 安装包 SHA-256 校验失败');
    }
    await fileSystem.promises.rename(partialPath, installerPath);
    const stat = await fileSystem.promises.lstat(installerPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== normalizedUpdate.asset.size) {
      throw new Error('Windows 更新安装包落盘结果无效');
    }
    return Object.freeze({
      version: normalizedUpdate.version,
      architecture: normalizedUpdate.architecture,
      updateRoot,
      stagingDirectory,
      installerPath,
      asset: normalizedUpdate.asset,
    });
  } catch (error) {
    if (fileHandle) {
      try { await fileHandle.close(); } catch {}
    }
    try { await reader.cancel(error); } catch {}
    removeOwnedStaging(stagingDirectory, updateRoot, fileSystem);
    throw error;
  }
}

function validateDownloadedInstaller(download, options = {}) {
  if (!download || typeof download !== 'object') throw new Error('Windows 更新下载记录无效');
  const updateRoot = assertCanonicalAbsolutePath(options.updateRoot, 'Windows 更新暂存根目录');
  if (download.updateRoot !== undefined
    && assertCanonicalAbsolutePath(download.updateRoot, 'Windows 更新下载根目录') !== updateRoot) {
    throw new Error('Windows 更新下载根目录不匹配');
  }
  const stagingDirectory = assertCanonicalAbsolutePath(download.stagingDirectory, 'Windows 更新暂存目录');
  const installerPath = assertCanonicalAbsolutePath(download.installerPath, 'Windows 更新安装包');
  const version = normalizeVersion(download.version);
  const architecture = assertWindowsArchitecture(download.architecture);
  if (!version) throw new Error('Windows 更新版本格式无效');
  const asset = normalizeWindowsAsset(download.asset, { version, architecture });
  if (path.dirname(stagingDirectory) !== updateRoot
    || path.basename(stagingDirectory).startsWith(WINDOWS_STAGING_PREFIX) === false
    || path.dirname(installerPath) !== stagingDirectory
    || path.basename(installerPath) !== asset.name) {
    throw new Error('Windows 更新安装包不在受信任的暂存目录');
  }
  return { version, architecture, updateRoot, stagingDirectory, installerPath, asset };
}

async function verifyWindowsInstaller(download, options = {}) {
  const validated = validateDownloadedInstaller(download, options);
  const fileSystem = options.fileSystem || fs;
  const rootStat = await fileSystem.promises.lstat(validated.updateRoot);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error('Windows 更新暂存根目录不安全');
  }
  const directoryStat = await fileSystem.promises.lstat(validated.stagingDirectory);
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
    throw new Error('Windows 更新暂存目录不安全');
  }
  const before = await fileSystem.promises.lstat(validated.installerPath);
  if (!before.isFile() || before.isSymbolicLink() || before.size !== validated.asset.size) {
    throw new Error('Windows 更新安装包大小或文件类型无效');
  }
  const checksum = crypto.createHash('sha256');
  const stream = fileSystem.createReadStream(validated.installerPath);
  for await (const chunk of stream) {
    if (options.signal?.aborted) {
      stream.destroy(options.signal.reason);
      throw options.signal.reason || new Error('Windows 更新校验已取消');
    }
    checksum.update(chunk);
  }
  const after = await fileSystem.promises.lstat(validated.installerPath);
  if (!after.isFile()
    || after.isSymbolicLink()
    || after.size !== before.size
    || after.mtimeMs !== before.mtimeMs
    || (before.dev !== undefined && after.dev !== before.dev)
    || (before.ino !== undefined && after.ino !== before.ino)) {
    throw new Error('Windows 更新安装包在校验期间发生变化');
  }
  if (checksum.digest('hex') !== validated.asset.digest) {
    throw new Error('Windows 更新安装包 SHA-256 校验失败');
  }
  return Object.freeze(validated);
}

async function launchWindowsInstaller(download, options = {}) {
  if ((options.platform || process.platform) !== 'win32') {
    throw new Error('NSIS 更新安装器只能在 Windows 上启动');
  }
  const verified = await verifyWindowsInstaller(download, options);
  const spawn = options.spawn || spawnChildProcess;
  if (typeof spawn !== 'function') throw new TypeError('Windows 更新安装器启动方式无效');
  // electron-builder's locked NSIS template only starts the updated app from
  // a silent install when --force-run is present. Keep the argument list fixed
  // rather than accepting anything from release metadata.
  const args = options.silent === false
    ? ['--updated']
    : ['/S', '--updated', '--force-run'];
  const spawnOptions = {
    cwd: verified.stagingDirectory,
    detached: true,
    shell: false,
    stdio: 'ignore',
    windowsHide: true,
  };
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(verified.installerPath, args, spawnOptions);
    } catch (error) {
      reject(error);
      return;
    }
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve(Object.freeze({ installerPath: verified.installerPath, args: Object.freeze([...args]) }));
    });
  });
}

module.exports = {
  WINDOWS_MANIFEST_ASSET_NAME,
  WINDOWS_MANIFEST_URL,
  WINDOWS_STAGING_PREFIX,
  WINDOWS_UPDATE_ARCHITECTURE,
  WINDOWS_UPDATE_CHANNEL,
  buildWindowsGitHubUserAgent,
  createWindowsUpdateStaging,
  downloadWindowsInstaller,
  expectedWindowsInstallerName,
  isExpectedWindowsAssetUrl,
  launchWindowsInstaller,
  selectWindowsManifestUpdate,
  selectWindowsReleaseUpdate,
  verifyWindowsInstaller,
  windowsAssetDownloadUrl,
};
