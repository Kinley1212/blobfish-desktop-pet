const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  MAX_RELEASE_ASSET_BYTES,
  REPOSITORY,
  normalizeVersion,
} = require('../src/core/github-release-updater');
const {
  WINDOWS_MANIFEST_ASSET_NAME,
  WINDOWS_UPDATE_ARCHITECTURE,
  WINDOWS_UPDATE_CHANNEL,
  expectedWindowsInstallerName,
  windowsAssetDownloadUrl,
} = require('../src/core/windows-release-updater');
const {
  WINDOWS_OUTPUT_DIRECTORY,
  readNativeVersion,
} = require('./package-win');

function generateWindowsReleaseManifest(options = {}) {
  const releaseDirectory = path.resolve(options.releaseDirectory || WINDOWS_OUTPUT_DIRECTORY);
  const version = normalizeVersion(options.version || readNativeVersion());
  if (!version) throw new Error('Windows release manifest requires a stable x.y.z version');
  const assetName = expectedWindowsInstallerName(version, WINDOWS_UPDATE_ARCHITECTURE);
  const assetPath = path.join(releaseDirectory, assetName);
  const assetStat = fs.lstatSync(assetPath);
  if (!assetStat.isFile()
    || assetStat.isSymbolicLink()
    || assetStat.size <= 0
    || assetStat.size > MAX_RELEASE_ASSET_BYTES) {
    throw new Error(`Windows NSIS release asset is invalid: ${assetPath}`);
  }
  const contents = fs.readFileSync(assetPath);
  const manifest = {
    channel: WINDOWS_UPDATE_CHANNEL,
    version,
    repository: REPOSITORY,
    releaseUrl: `https://github.com/${REPOSITORY}/releases/tag/v${version}`,
    assets: {
      [WINDOWS_UPDATE_ARCHITECTURE]: {
        type: 'nsis',
        name: assetName,
        size: contents.length,
        digest: `sha256:${crypto.createHash('sha256').update(contents).digest('hex')}`,
        url: windowsAssetDownloadUrl(version, assetName),
      },
    },
  };
  const outputPath = path.join(releaseDirectory, WINDOWS_MANIFEST_ASSET_NAME);
  fs.writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  return Object.freeze({ manifest: Object.freeze(manifest), outputPath });
}

if (require.main === module) {
  try {
    const releaseDirectory = process.argv[2];
    const result = generateWindowsReleaseManifest({ releaseDirectory });
    console.log(`Created ${result.outputPath}`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = {
  generateWindowsReleaseManifest,
};
