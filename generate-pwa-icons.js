/**
 * Generate app and PWA branding assets from the shared SVG logo.
 * Usage: node generate-pwa-icons.js
 * Requires: sharp
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = __dirname;
const INPUT = path.join(ROOT, 'assets', 'disciplineTrackerLogo.svg');
const OUTPUTS = [
  { file: 'assets/disciplineTrackerLogo.png', size: 512 },
  { file: 'assets/icon.png', size: 512 },
  { file: 'assets/adaptive-icon.png', size: 512 },
  { file: 'assets/splash.png', size: 512 },
  { file: 'assets/favicon.png', size: 48 },
  { file: 'public/icons/icon-192x192.png', size: 192 },
  { file: 'public/icons/icon-512x512.png', size: 512 },
  { file: 'public/icons/apple-touch-icon.png', size: 180 },
];

async function generate() {
  for (const output of OUTPUTS) {
    const destination = path.join(ROOT, output.file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    await sharp(INPUT)
      .resize(output.size, output.size, { fit: 'contain' })
      .png()
      .toFile(destination);
    console.log(`Generated ${output.file} (${output.size}x${output.size})`);
  }
}

generate().catch(error => {
  console.error('[generate-pwa-icons] Could not generate branding assets:', error);
  process.exitCode = 1;
});
