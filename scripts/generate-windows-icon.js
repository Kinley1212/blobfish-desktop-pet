const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const defaultSource = path.join(root, 'native-appkit', 'App', 'AppIcon.icns');
const defaultDestination = path.join(root, 'resources', 'windows', 'AppIcon.ico');
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const WINDOWS_ICON_SIZES = Object.freeze([32, 64, 128, 256]);

function readIcnsPngs(sourcePath) {
  const file = fs.readFileSync(sourcePath);
  if (file.length < 8 || file.toString('ascii', 0, 4) !== 'icns') {
    throw new Error(`Not an ICNS file: ${sourcePath}`);
  }
  if (file.readUInt32BE(4) !== file.length) {
    throw new Error(`Invalid ICNS length: ${sourcePath}`);
  }

  const images = new Map();
  for (let offset = 8; offset < file.length;) {
    if (offset + 8 > file.length) throw new Error(`Truncated ICNS entry: ${sourcePath}`);
    const entryLength = file.readUInt32BE(offset + 4);
    if (entryLength < 8 || offset + entryLength > file.length) {
      throw new Error(`Invalid ICNS entry length at byte ${offset}: ${sourcePath}`);
    }
    const data = file.subarray(offset + 8, offset + entryLength);
    if (data.length >= 24 && data.subarray(0, 8).equals(PNG_SIGNATURE)) {
      const width = data.readUInt32BE(16);
      const height = data.readUInt32BE(20);
      if (width === height && WINDOWS_ICON_SIZES.includes(width) && !images.has(width)) {
        images.set(width, Buffer.from(data));
      }
    }
    offset += entryLength;
  }

  const missing = WINDOWS_ICON_SIZES.filter((size) => !images.has(size));
  if (missing.length > 0) {
    throw new Error(`ICNS is missing PNG icon sizes: ${missing.join(', ')}`);
  }
  return WINDOWS_ICON_SIZES.map((size) => ({ size, data: images.get(size) }));
}

function createIco(images) {
  const headerLength = 6 + (images.length * 16);
  const header = Buffer.alloc(headerLength);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  let imageOffset = headerLength;
  images.forEach(({ size, data }, index) => {
    const entryOffset = 6 + (index * 16);
    header.writeUInt8(size === 256 ? 0 : size, entryOffset);
    header.writeUInt8(size === 256 ? 0 : size, entryOffset + 1);
    header.writeUInt8(0, entryOffset + 2);
    header.writeUInt8(0, entryOffset + 3);
    header.writeUInt16LE(1, entryOffset + 4);
    header.writeUInt16LE(32, entryOffset + 6);
    header.writeUInt32LE(data.length, entryOffset + 8);
    header.writeUInt32LE(imageOffset, entryOffset + 12);
    imageOffset += data.length;
  });

  return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

function generateWindowsIcon(options = {}) {
  const sourcePath = options.sourcePath || defaultSource;
  const destinationPath = options.destinationPath || defaultDestination;
  const ico = createIco(readIcnsPngs(sourcePath));
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  fs.writeFileSync(destinationPath, ico);
  return destinationPath;
}

if (require.main === module) {
  const destinationPath = generateWindowsIcon();
  console.log(destinationPath);
}

module.exports = {
  PNG_SIGNATURE,
  WINDOWS_ICON_SIZES,
  createIco,
  generateWindowsIcon,
  readIcnsPngs,
};
