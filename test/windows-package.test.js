const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const packageManifest = require('../package.json');
const {
  APP_ID,
  ELECTRON_VERSION,
  PRODUCT_NAME,
  WINDOWS_EXCLUDED_GLOBS,
  WINDOWS_ICON_PATH,
  WINDOWS_TARGET_NAMES,
  createWindowsConfig,
  expectedArtifactPaths,
  readNativeVersion,
} = require('../scripts/package-win');
const {
  PNG_SIGNATURE,
  WINDOWS_ICON_SIZES,
  generateWindowsIcon,
} = require('../scripts/generate-windows-icon');

function readIcoEntries(filePath) {
  const file = fs.readFileSync(filePath);
  assert.equal(file.readUInt16LE(0), 0);
  assert.equal(file.readUInt16LE(2), 1);
  const count = file.readUInt16LE(4);
  return Array.from({ length: count }, (_unused, index) => {
    const offset = 6 + (index * 16);
    const width = file.readUInt8(offset) || 256;
    const height = file.readUInt8(offset + 1) || 256;
    const dataLength = file.readUInt32LE(offset + 8);
    const dataOffset = file.readUInt32LE(offset + 12);
    return {
      width,
      height,
      data: file.subarray(dataOffset, dataOffset + dataLength),
    };
  });
}

test('Windows packaging keeps the root Electron version but labels artifacts with the native release', () => {
  const nativeVersion = readNativeVersion();
  const config = createWindowsConfig({ version: nativeVersion, outputDirectory: 'test-output' });

  assert.equal(packageManifest.version, '1.4.5');
  assert.match(nativeVersion, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  assert.equal(ELECTRON_VERSION, '43.1.1');
  assert.equal(config.extraMetadata.version, nativeVersion);
  assert.equal(config.productName, PRODUCT_NAME);
  assert.equal(config.appId, APP_ID);
  assert.deepEqual(WINDOWS_TARGET_NAMES, ['nsis', 'portable', 'zip']);
  assert.equal(config.nsis.perMachine, false);
  assert.equal(config.nsis.packElevateHelper, false);
  assert.equal(config.win.requestedExecutionLevel, 'asInvoker');
  assert.equal(config.forceCodeSigning, false);
  assert.match(config.nsis.artifactName, /-Setup\.\$\{ext\}$/);
  assert.match(config.portable.artifactName, /-Portable\.\$\{ext\}$/);
  assert.equal(config.artifactName, `Blobfish-Windows-Local-${nativeVersion}-x64.\${ext}`);
  assert.deepEqual(
    expectedArtifactPaths(nativeVersion, 'release-output').map((entry) => path.basename(entry)),
    [
      `Blobfish-Windows-Local-${nativeVersion}-x64-Setup.exe`,
      `Blobfish-Windows-Local-${nativeVersion}-x64-Portable.exe`,
      `Blobfish-Windows-Local-${nativeVersion}-x64.zip`,
    ],
  );
});

test('Windows package carries every runtime-only platform helper outside the asar', () => {
  const config = createWindowsConfig({ version: '2.6.1', outputDirectory: 'test-output' });
  const resources = new Map(config.extraResources.map((entry) => [entry.to.replaceAll('\\', '/'), entry.from]));

  assert.equal(resources.get('integrations'), path.join(__dirname, '..', 'integrations'));
  assert.equal(resources.get('windows/AppIcon.ico'), WINDOWS_ICON_PATH);
  assert.equal(
    resources.get('native/windows-agent-event-sender.ps1'),
    path.join(__dirname, '..', 'scripts', 'windows-agent-event-sender.ps1'),
  );
  assert.equal(
    resources.get('platform/windows-calendar-helper.ps1'),
    path.join(__dirname, '..', 'scripts', 'windows-calendar-helper.ps1'),
  );
  for (const source of resources.values()) assert.ok(fs.existsSync(source));
});

test('Windows package file rules exclude every dedicated dialogue and social asset', () => {
  const config = createWindowsConfig({ version: '2.6.1', outputDirectory: 'test-output' });
  const requiredExclusions = [
    '!src/dialogue.html',
    '!src/dialogue.js',
    '!src/dialogue-preload.js',
    '!src/styles/dialogue.css',
    '!src/core/dialogue-loader.js',
    '!src/core/dialogue-model.js',
    '!src/core/mini-games.js',
    '!src/packs/dialogues/**/*',
    '!src/packs/accessories/message-envelope/**/*',
    '!src/packs/accessories/message-flying-letter/**/*',
    '!src/packs/accessories/message-mailbox/**/*',
    '!src/packs/accessories/message-sea-mail/**/*',
  ];

  assert.deepEqual(WINDOWS_EXCLUDED_GLOBS, requiredExclusions);
  for (const exclusion of requiredExclusions) assert.ok(config.files.includes(exclusion));
  assert.ok(config.files.includes('src/**/*'));
  assert.ok(config.files.includes('package.json'));
});

test('Windows main process wires platform services without macOS helper fallthrough', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');

  assert.match(source, /readBattery\(\{ platform: process\.platform, execFile \}\)/);
  assert.match(source, /windows-calendar-helper\.ps1/);
  assert.match(source, /windows-agent-event-sender\.ps1/);
  assert.match(source, /new AgentBridge\(getAgentSocketPath\(\), \{\s*platform: process\.platform,/);
  assert.match(source, /agentSocketPath: getAgentSocketPath\(\),\s*platform: process\.platform,/);
  assert.match(source, /provider === 'claude' && isMacOS/);
  assert.match(source, /process\.resourcesPath, 'windows', 'AppIcon\.ico'/);
  assert.match(source, /WINDOWS_MANIFEST_URL/);
  assert.match(source, /selectWindowsManifestUpdate/);
  assert.match(source, /downloadWindowsInstaller\(update/);
  assert.match(source, /launchWindowsInstaller\(download/);
  assert.match(source, /loginItemOptions\(enabled/);
  assert.match(source, /tasksActive: currentAgentSnapshot\.activeCount > 0/);
  assert.match(source, /calculatePetHomePlacement\(primaryWorkArea, getPetMetrics\(\)\)/);
  assert.doesNotMatch(source, /const MAX_COORD =/);
  assert.doesNotMatch(source, /readMacBattery\(\)/);
});

test('formal releases build and attach the Windows installer and trusted update manifest', () => {
  const releaseWorkflow = fs.readFileSync(
    path.join(__dirname, '..', '.github', 'workflows', 'release.yml'),
    'utf8',
  );
  const localWorkflow = fs.readFileSync(
    path.join(__dirname, '..', '.github', 'workflows', 'windows-local.yml'),
    'utf8',
  );

  assert.match(releaseWorkflow, /build-windows:/);
  assert.match(releaseWorkflow, /npm run package:win:x64/);
  assert.match(releaseWorkflow, /asar\.extractFile\(process\.argv\[1\],'package\.json'\)/);
  assert.match(releaseWorkflow, /Packaged version \$packagedVersion does not match tag \$tagVersion/);
  assert.match(releaseWorkflow, /generate-windows-release-manifest\.js release\/windows-x64/);
  assert.match(releaseWorkflow, /release\/Blobfish-Windows-Local-\*-x64-Setup\.exe/);
  assert.match(releaseWorkflow, /release\/blobfish-windows-latest\.json/);
  assert.match(localWorkflow, /Generate Windows update manifest/);
  assert.match(localWorkflow, /Packaged version \$packagedVersion does not match product version \$version/);
  assert.match(localWorkflow, /blobfish-windows-latest\.json/);
});

test('checked-in Windows icon is a reproducible multi-size ICO derived from AppIcon.icns', () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-windows-icon-'));
  const generatedPath = path.join(temporaryDirectory, 'AppIcon.ico');
  try {
    generateWindowsIcon({ destinationPath: generatedPath });
    assert.deepEqual(fs.readFileSync(generatedPath), fs.readFileSync(WINDOWS_ICON_PATH));

    const entries = readIcoEntries(WINDOWS_ICON_PATH);
    assert.deepEqual(entries.map(({ width }) => width), WINDOWS_ICON_SIZES);
    for (const entry of entries) {
      assert.equal(entry.height, entry.width);
      assert.ok(entry.data.subarray(0, 8).equals(PNG_SIGNATURE));
    }
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
