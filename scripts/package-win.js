const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const packageManifest = require('../package.json');
const { WINDOWS_LOCAL_EXCLUDED_PATHS } = require('../src/core/product-profile');

const PRODUCT_NAME = '水滴鱼 Windows 本地版';
const APP_ID = 'com.blobfish.desktop-pet.windows.local';
const ELECTRON_VERSION = packageManifest.devDependencies.electron;
const WINDOWS_ARCHITECTURE = 'x64';
const WINDOWS_TARGET_NAMES = Object.freeze(['nsis', 'portable', 'zip']);
const WINDOWS_ICON_PATH = path.join(root, 'resources', 'windows', 'AppIcon.ico');
const WINDOWS_OUTPUT_DIRECTORY = path.join(root, 'release', 'windows-x64');
const NATIVE_INFO_PLIST_PATH = path.join(root, 'native-appkit', 'App', 'Info.plist');
const WINDOWS_SOCIAL_ASSET_PATHS = Object.freeze([
  'src/packs/accessories/message-envelope',
  'src/packs/accessories/message-flying-letter',
  'src/packs/accessories/message-mailbox',
  'src/packs/accessories/message-sea-mail',
]);

function createExclusionGlob(relativePath) {
  const sourcePath = path.join(root, relativePath);
  if (!fs.existsSync(sourcePath)) throw new Error(`Windows exclusion path does not exist: ${relativePath}`);
  return fs.statSync(sourcePath).isDirectory() ? `!${relativePath}/**/*` : `!${relativePath}`;
}

const WINDOWS_EXCLUDED_GLOBS = Object.freeze(
  [...WINDOWS_LOCAL_EXCLUDED_PATHS, ...WINDOWS_SOCIAL_ASSET_PATHS].map(createExclusionGlob),
);

function readNativeVersion(infoPlistPath = NATIVE_INFO_PLIST_PATH) {
  const infoPlist = fs.readFileSync(infoPlistPath, 'utf8');
  const match = infoPlist.match(
    /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/,
  );
  if (!match || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(match[1])) {
    throw new Error(`Cannot read a valid native app version from ${infoPlistPath}`);
  }
  return match[1];
}

function createWindowsConfig(options = {}) {
  const version = options.version || readNativeVersion();
  const outputDirectory = options.outputDirectory || WINDOWS_OUTPUT_DIRECTORY;
  return {
    appId: APP_ID,
    productName: PRODUCT_NAME,
    electronVersion: ELECTRON_VERSION,
    asar: true,
    npmRebuild: false,
    forceCodeSigning: false,
    artifactName: `Blobfish-Windows-Local-${version}-x64.\${ext}`,
    extraMetadata: {
      version,
      description: '不含串门、远程社交与角色对话的本地 Windows 桌宠',
    },
    directories: {
      output: outputDirectory,
    },
    files: [
      'src/**/*',
      ...WINDOWS_EXCLUDED_GLOBS,
      'package.json',
    ],
    extraResources: [
      {
        from: path.join(root, 'integrations'),
        to: 'integrations',
      },
      {
        from: WINDOWS_ICON_PATH,
        to: path.join('windows', 'AppIcon.ico'),
      },
      {
        from: path.join(root, 'scripts', 'windows-agent-event-sender.ps1'),
        to: path.join('native', 'windows-agent-event-sender.ps1'),
      },
      {
        from: path.join(root, 'scripts', 'windows-calendar-helper.ps1'),
        to: path.join('platform', 'windows-calendar-helper.ps1'),
      },
    ],
    win: {
      icon: WINDOWS_ICON_PATH,
      legalTrademarks: '',
      requestedExecutionLevel: 'asInvoker',
    },
    nsis: {
      oneClick: true,
      perMachine: false,
      packElevateHelper: false,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: PRODUCT_NAME,
      uninstallDisplayName: `${PRODUCT_NAME} ${version}`,
      artifactName: `Blobfish-Windows-Local-${version}-x64-Setup.\${ext}`,
    },
    portable: {
      artifactName: `Blobfish-Windows-Local-${version}-x64-Portable.\${ext}`,
    },
  };
}

function expectedArtifactPaths(version, outputDirectory = WINDOWS_OUTPUT_DIRECTORY) {
  return [
    path.join(outputDirectory, `Blobfish-Windows-Local-${version}-x64-Setup.exe`),
    path.join(outputDirectory, `Blobfish-Windows-Local-${version}-x64-Portable.exe`),
    path.join(outputDirectory, `Blobfish-Windows-Local-${version}-x64.zip`),
  ];
}

async function packageWindows() {
  if (process.platform !== 'win32') {
    throw new Error('Windows packages must be built on Windows; use the Windows packaging workflow or a Windows x64 machine.');
  }
  if (process.argv[2] !== WINDOWS_ARCHITECTURE) {
    throw new Error('Usage: node scripts/package-win.js x64');
  }
  if (!fs.existsSync(WINDOWS_ICON_PATH)) {
    throw new Error(`Windows icon is missing; run npm run icon:win first: ${WINDOWS_ICON_PATH}`);
  }

  const version = readNativeVersion();
  fs.rmSync(WINDOWS_OUTPUT_DIRECTORY, { recursive: true, force: true });
  fs.mkdirSync(WINDOWS_OUTPUT_DIRECTORY, { recursive: true });

  const { Arch, Platform, build } = require('electron-builder');
  await build({
    targets: Platform.WINDOWS.createTarget(WINDOWS_TARGET_NAMES, Arch.x64),
    config: createWindowsConfig({ version }),
  });

  const missing = expectedArtifactPaths(version).filter((artifactPath) => !fs.existsSync(artifactPath));
  if (missing.length > 0) {
    throw new Error(`Windows packaging did not create the expected artifacts:\n${missing.join('\n')}`);
  }
  for (const artifactPath of expectedArtifactPaths(version)) console.log(`Created ${artifactPath}`);
}

if (require.main === module) {
  packageWindows().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  APP_ID,
  ELECTRON_VERSION,
  PRODUCT_NAME,
  WINDOWS_ARCHITECTURE,
  WINDOWS_EXCLUDED_GLOBS,
  WINDOWS_ICON_PATH,
  WINDOWS_OUTPUT_DIRECTORY,
  WINDOWS_SOCIAL_ASSET_PATHS,
  WINDOWS_TARGET_NAMES,
  createWindowsConfig,
  expectedArtifactPaths,
  packageWindows,
  readNativeVersion,
};
