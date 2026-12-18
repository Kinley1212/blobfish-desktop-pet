const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  REPOSITORY,
} = require('../src/core/github-release-updater');
const {
  WINDOWS_MANIFEST_ASSET_NAME,
  WINDOWS_MANIFEST_URL,
  WINDOWS_UPDATE_CHANNEL,
  buildWindowsGitHubUserAgent,
  createWindowsUpdateStaging,
  downloadWindowsInstaller,
  expectedWindowsInstallerName,
  launchWindowsInstaller,
  selectWindowsManifestUpdate,
  selectWindowsReleaseUpdate,
  verifyWindowsInstaller,
  windowsAssetDownloadUrl,
} = require('../src/core/windows-release-updater');
const {
  generateWindowsReleaseManifest,
} = require('../scripts/generate-windows-release-manifest');
const {
  expectedArtifactPaths,
} = require('../scripts/package-win');

function digest(contents) {
  return crypto.createHash('sha256').update(contents).digest('hex');
}

function manifestFor(contents, overrides = {}) {
  const version = overrides.version || '2.6.2';
  const name = expectedWindowsInstallerName(version);
  return {
    channel: WINDOWS_UPDATE_CHANNEL,
    version,
    repository: REPOSITORY,
    releaseUrl: `https://github.com/${REPOSITORY}/releases/tag/v${version}`,
    assets: {
      x64: {
        type: 'nsis',
        name,
        size: contents.length,
        digest: `sha256:${digest(contents)}`,
        url: windowsAssetDownloadUrl(version, name),
      },
    },
    ...overrides,
  };
}

function availableUpdate(contents, overrides = {}) {
  return selectWindowsManifestUpdate(manifestFor(contents, overrides.manifest), {
    currentVersion: overrides.currentVersion || '2.6.1',
    architecture: overrides.architecture || 'x64',
  });
}

function responseFor(chunks, options = {}) {
  const values = chunks.map((chunk) => new Uint8Array(chunk));
  let index = 0;
  let cancelled = false;
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    headers: {
      get(name) {
        if (name.toLowerCase() !== 'content-length') return null;
        return options.contentLength === undefined
          ? String(values.reduce((total, value) => total + value.byteLength, 0))
          : options.contentLength;
      },
    },
    body: {
      getReader() {
        return {
          async read() {
            if (index >= values.length) return { done: true, value: undefined };
            const value = values[index];
            index += 1;
            return { done: false, value };
          },
          async cancel() {
            cancelled = true;
          },
        };
      },
    },
    wasCancelled: () => cancelled,
  };
}

function createDownloadedFixture(contents = Buffer.from('verified windows installer')) {
  const updateRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-windows-update-root-'));
  const stagingDirectory = fs.mkdtempSync(path.join(updateRoot, 'release-windows-'));
  const version = '2.6.2';
  const name = expectedWindowsInstallerName(version);
  const installerPath = path.join(stagingDirectory, name);
  fs.writeFileSync(installerPath, contents);
  return {
    updateRoot,
    contents,
    download: {
      version,
      architecture: 'x64',
      updateRoot,
      stagingDirectory,
      installerPath,
      asset: {
        type: 'nsis',
        name,
        size: contents.length,
        digest: digest(contents),
        url: windowsAssetDownloadUrl(version, name),
      },
    },
    dispose() {
      fs.rmSync(updateRoot, { recursive: true, force: true });
    },
  };
}

test('selects only the Windows x64 NSIS asset from a dedicated trusted manifest', () => {
  const contents = Buffer.from('setup');
  const update = availableUpdate(contents);

  assert.equal(WINDOWS_MANIFEST_ASSET_NAME, 'blobfish-windows-latest.json');
  assert.equal(
    WINDOWS_MANIFEST_URL,
    `https://github.com/${REPOSITORY}/releases/latest/download/blobfish-windows-latest.json`,
  );
  assert.equal(update.state, 'available');
  assert.equal(update.channel, 'windows-local');
  assert.equal(update.architecture, 'x64');
  assert.equal(update.asset.type, 'nsis');
  assert.equal(update.asset.name, 'Blobfish-Windows-Local-2.6.2-x64-Setup.exe');
  assert.equal(path.basename(expectedArtifactPaths('2.6.2')[0]), update.asset.name);
  assert.equal(update.asset.digest, digest(contents));
  assert.equal(buildWindowsGitHubUserAgent('2.6.1'), 'blobfish-desktop-pet-windows-local/2.6.1 (Windows updater)');
});

test('selects the exact setup asset from GitHub release metadata and rejects unsafe variants', () => {
  const contents = Buffer.from('setup');
  const source = manifestFor(contents);
  const release = {
    tag_name: 'v2.6.2',
    draft: false,
    prerelease: false,
    html_url: source.releaseUrl,
    published_at: '2026-08-23T00:00:00Z',
    assets: [{
      name: source.assets.x64.name,
      size: source.assets.x64.size,
      digest: source.assets.x64.digest,
      browser_download_url: source.assets.x64.url,
    }],
  };
  assert.equal(
    selectWindowsReleaseUpdate(release, { currentVersion: '2.6.1', architecture: 'x64' }).asset.name,
    source.assets.x64.name,
  );
  assert.throws(
    () => selectWindowsReleaseUpdate({ ...release, prerelease: true }, { currentVersion: '2.6.1', architecture: 'x64' }),
    /Windows 正式版/,
  );
  assert.throws(
    () => selectWindowsManifestUpdate({ ...source, channel: 'native-appkit' }, { currentVersion: '2.6.1', architecture: 'x64' }),
    /频道不匹配/,
  );
  assert.throws(
    () => selectWindowsManifestUpdate({ ...source, repository: 'someone/else' }, { currentVersion: '2.6.1', architecture: 'x64' }),
    /来源不匹配/,
  );
  assert.throws(
    () => selectWindowsManifestUpdate(source, { currentVersion: '2.6.1', architecture: 'arm64' }),
    /x64/,
  );
  assert.throws(
    () => selectWindowsManifestUpdate({
      ...source,
      assets: { x64: { ...source.assets.x64, name: 'Blobfish-Windows-Local-2.6.2-x64-Portable.exe' } },
    }, { currentVersion: '2.6.1', architecture: 'x64' }),
    /名称无效/,
  );
  assert.throws(
    () => selectWindowsManifestUpdate({
      ...source,
      assets: { x64: { ...source.assets.x64, url: 'https://example.com/setup.exe' } },
    }, { currentVersion: '2.6.1', architecture: 'x64' }),
    /下载地址无效/,
  );
  assert.throws(
    () => selectWindowsManifestUpdate({
      ...source,
      assets: {
        x64: {
          ...source.assets.x64,
          url: `https://github.com/${REPOSITORY}/releases/download/v2.6.1/${source.assets.x64.name}`,
        },
      },
    }, { currentVersion: '2.6.1', architecture: 'x64' }),
    /下载地址无效/,
  );
});

test('returns up-to-date before exposing an installer', () => {
  const result = selectWindowsManifestUpdate(manifestFor(Buffer.from('setup')), {
    currentVersion: '2.6.2',
    architecture: 'x64',
  });
  assert.deepEqual(result, {
    state: 'up-to-date',
    channel: 'windows-local',
    currentVersion: '2.6.2',
    version: '2.6.2',
  });
});

test('downloads into a private unique staging directory and promotes only an exact verified file', async () => {
  const updateRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-windows-download-'));
  const first = Buffer.from('verified ');
  const second = Buffer.from('installer');
  const contents = Buffer.concat([first, second]);
  const update = availableUpdate(contents);
  const response = responseFor([first, second]);
  const requests = [];
  const progress = [];
  try {
    const result = await downloadWindowsInstaller(update, {
      updateRoot,
      fetch: async (...args) => {
        requests.push(args);
        return response;
      },
      onProgress: (entry) => progress.push(entry),
    });

    assert.equal(path.dirname(result.stagingDirectory), updateRoot);
    assert.match(path.basename(result.stagingDirectory), /^release-windows-/);
    assert.equal(result.updateRoot, updateRoot);
    assert.equal(path.basename(result.installerPath), expectedWindowsInstallerName('2.6.2'));
    assert.deepEqual(fs.readFileSync(result.installerPath), contents);
    assert.equal(fs.existsSync(`${result.installerPath}.download`), false);
    assert.equal(requests[0][0], update.asset.url);
    assert.equal(requests[0][1].headers['User-Agent'], buildWindowsGitHubUserAgent('2.6.1'));
    assert.deepEqual(progress, [
      { received: first.length, total: contents.length },
      { received: contents.length, total: contents.length },
    ]);
    assert.equal(response.wasCancelled(), false);
    await verifyWindowsInstaller(result, { updateRoot });
  } finally {
    fs.rmSync(updateRoot, { recursive: true, force: true });
  }
});

test('rejects size and digest mismatches without leaving a runnable partial installer', async () => {
  const contents = Buffer.from('expected installer');
  for (const scenario of [
    {
      name: 'oversized body',
      manifestContents: contents,
      response: () => responseFor([Buffer.concat([contents, Buffer.from('x')])], { contentLength: null }),
      message: /超过/,
    },
    {
      name: 'wrong digest',
      manifestContents: contents,
      response: () => responseFor([Buffer.alloc(contents.length, 0x78)]),
      message: /SHA-256/,
    },
  ]) {
    const updateRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-windows-reject-'));
    const update = availableUpdate(scenario.manifestContents);
    try {
      await assert.rejects(
        downloadWindowsInstaller(update, {
          updateRoot,
          fetch: async () => scenario.response(),
        }),
        scenario.message,
        scenario.name,
      );
      assert.deepEqual(fs.readdirSync(updateRoot), []);
    } finally {
      fs.rmSync(updateRoot, { recursive: true, force: true });
    }
  }
});

test('rejects relative or linked staging roots', () => {
  assert.throws(() => createWindowsUpdateStaging('updates'), /绝对路径/);
  assert.throws(() => createWindowsUpdateStaging(path.resolve('linked-updates'), {
    fileSystem: {
      mkdirSync() {},
      lstatSync() {
        return {
          isDirectory: () => true,
          isSymbolicLink: () => true,
        };
      },
      mkdtempSync() {
        throw new Error('must not create staging below a linked root');
      },
    },
  }), /不安全/);
});

test('re-verifies SHA-256 immediately before a direct detached NSIS launch', async () => {
  const fixture = createDownloadedFixture();
  const calls = [];
  let unrefCount = 0;
  try {
    const result = await launchWindowsInstaller(fixture.download, {
      updateRoot: fixture.updateRoot,
      platform: 'win32',
      spawn(command, args, options) {
        calls.push([command, args, options]);
        const child = new EventEmitter();
        child.unref = () => { unrefCount += 1; };
        queueMicrotask(() => child.emit('spawn'));
        return child;
      },
    });

    assert.deepEqual(result.args, ['/S', '--updated', '--force-run']);
    assert.equal(unrefCount, 1);
    assert.deepEqual(calls, [[
      fixture.download.installerPath,
      ['/S', '--updated', '--force-run'],
      {
        cwd: fixture.download.stagingDirectory,
        detached: true,
        shell: false,
        stdio: 'ignore',
        windowsHide: true,
      },
    ]]);
  } finally {
    fixture.dispose();
  }
});

test('never launches an installer outside the trusted root or after it changes', async () => {
  const fixture = createDownloadedFixture();
  let spawnCount = 0;
  const options = {
    updateRoot: fixture.updateRoot,
    platform: 'win32',
    spawn() {
      spawnCount += 1;
      throw new Error('must not spawn');
    },
  };
  try {
    await assert.rejects(
      launchWindowsInstaller({
        ...fixture.download,
        stagingDirectory: path.dirname(fixture.updateRoot),
        installerPath: path.join(path.dirname(fixture.updateRoot), fixture.download.asset.name),
      }, options),
      /不在受信任/,
    );
    fs.appendFileSync(fixture.download.installerPath, 'tampered');
    await assert.rejects(launchWindowsInstaller(fixture.download, options), /大小|SHA-256/);
    assert.equal(spawnCount, 0);
  } finally {
    fixture.dispose();
  }
});

test('generates a deterministic Windows-only manifest for the NSIS setup artifact', () => {
  const releaseDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-windows-manifest-'));
  const version = '2.6.2';
  const contents = Buffer.from('windows setup artifact');
  const assetName = expectedWindowsInstallerName(version);
  fs.writeFileSync(path.join(releaseDirectory, assetName), contents);
  try {
    const { manifest, outputPath } = generateWindowsReleaseManifest({ releaseDirectory, version });
    assert.equal(path.basename(outputPath), WINDOWS_MANIFEST_ASSET_NAME);
    assert.deepEqual(manifest, {
      channel: 'windows-local',
      version,
      repository: REPOSITORY,
      releaseUrl: `https://github.com/${REPOSITORY}/releases/tag/v${version}`,
      assets: {
        x64: {
          type: 'nsis',
          name: assetName,
          size: contents.length,
          digest: `sha256:${digest(contents)}`,
          url: windowsAssetDownloadUrl(version, assetName),
        },
      },
    });
    assert.deepEqual(JSON.parse(fs.readFileSync(outputPath, 'utf8')), manifest);
  } finally {
    fs.rmSync(releaseDirectory, { recursive: true, force: true });
  }
});
