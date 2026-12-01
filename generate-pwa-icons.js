/**
 * Run this script once to generate PWA icons from your existing logo.
 * Usage: node generate-pwa-icons.js
 * Requires: npm install sharp
 */

const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const INPUT = path.join(__dirname, 'assets', 'habitTrackerLogo.png');
const OUTPUT_DIR = path.join(__dirname, 'dist', 'icons');

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

const icons = [
  { name: 'icon-192x192.png', size: 192 },
  { name: 'icon-512x512.png', size: 512 },
  { name: 'apple-touch-icon.png', size: 180 },
];

async function generate() {
  for (const icon of icons) {
    const pad = Math.round(icon.size * 0.15);
    const logoSize = icon.size - pad * 2;

    // Resize logo with transparent background
    const resized = await sharp(INPUT)
      .resize(logoSize, logoSize, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer();

    // Place on white background (iOS clips to rounded square automatically)
    await sharp({
      create: { width: icon.size, height: icon.size, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 255 } },
    })
      .composite([{ input: resized, gravity: 'center' }])
      .png()
      .toFile(path.join(OUTPUT_DIR, icon.name));

    console.log(`Generated: ${icon.name} (${icon.size}x${icon.size})`);
  }
  console.log('All icons generated in dist/icons/ and public/icons/');
}

generate().catch(console.error);
