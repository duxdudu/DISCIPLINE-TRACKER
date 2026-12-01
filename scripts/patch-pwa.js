/**
 * Copies PWA assets into dist and prepares the exported app shell for install.
 * Run after: npx expo export --platform web
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const distDir = path.join(ROOT, 'dist');
const publicDir = path.join(ROOT, 'public');
const indexPath = path.join(distDir, 'index.html');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function addToHead(html, tag) {
  return html.replace('</head>', `${tag}\n</head>`);
}

copyDir(publicDir, distDir);
console.log('[pwa-patch] Copied public/ → dist/');

if (!fs.existsSync(indexPath)) {
  console.error('[pwa-patch] dist/index.html not found. Run expo export first.');
  process.exit(1);
}

let html = fs.readFileSync(indexPath, 'utf8');
const viewportTag = html.match(/<meta\s+name=["']viewport["']\s+content=["']([^"']*)["'][^>]*>/i);
if (!viewportTag) {
  console.error('[pwa-patch] Could not find the viewport meta tag in dist/index.html.');
  process.exit(1);
}
if (!viewportTag[1].includes('viewport-fit=cover')) {
  const content = `${viewportTag[1]}, viewport-fit=cover`;
  html = html.replace(viewportTag[0], viewportTag[0].replace(viewportTag[1], content));
}

const tags = [];
if (!/<link\b[^>]*rel=["']manifest["']/i.test(html)) {
  tags.push('<link rel="manifest" href="/manifest.json" />');
}
if (!/<meta\b[^>]*name=["']apple-mobile-web-app-capable["']/i.test(html)) {
  tags.push('<meta name="apple-mobile-web-app-capable" content="yes" />');
}
if (!/<meta\b[^>]*name=["']apple-mobile-web-app-status-bar-style["']/i.test(html)) {
  tags.push('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />');
}
if (!/<meta\b[^>]*name=["']apple-mobile-web-app-title["']/i.test(html)) {
  tags.push('<meta name="apple-mobile-web-app-title" content="Discipline Tracker" />');
}
if (!/<meta\b[^>]*name=["']mobile-web-app-capable["']/i.test(html)) {
  tags.push('<meta name="mobile-web-app-capable" content="yes" />');
}
if (!/<link\b[^>]*rel=["']apple-touch-icon["']/i.test(html)) {
  tags.push('<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />');
}
if (!html.includes('id="pwa-autofill-style"')) {
  tags.push(`<style id="pwa-autofill-style">
    input:-webkit-autofill,
    input:-webkit-autofill:hover,
    input:-webkit-autofill:focus,
    input:-webkit-autofill:active {
      -webkit-box-shadow: 0 0 0 1000px #f9fafb inset !important;
      box-shadow: 0 0 0 1000px #f9fafb inset !important;
      -webkit-text-fill-color: #111827 !important;
      caret-color: #111827 !important;
      transition: background-color 9999s ease-in-out 0s;
    }
    @media (prefers-color-scheme: dark) {
      input:-webkit-autofill,
      input:-webkit-autofill:hover,
      input:-webkit-autofill:focus,
      input:-webkit-autofill:active {
        -webkit-box-shadow: 0 0 0 1000px #0f172a inset !important;
        box-shadow: 0 0 0 1000px #0f172a inset !important;
        -webkit-text-fill-color: #f1f5f9 !important;
        caret-color: #f1f5f9 !important;
      }
    }
  </style>`);
}
if (!/serviceWorker\.register\s*\(\s*['"]\/service-worker\.js['"]/i.test(html)) {
  tags.push(`<script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' })
          .then(function (registration) {
            registration.update().catch(function (error) {
              console.warn('[PWA] Could not check for an update:', error);
            });
            console.log('[PWA] Service worker ready:', registration.scope);
          })
          .catch(function (error) {
            console.warn('[PWA] Service worker registration failed:', error);
          });
      });
    }
  </script>`);
}
if (tags.length) html = addToHead(html, `<!-- Discipline Tracker PWA -->\n  ${tags.join('\n  ')}`);

const buildAssets = Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi))
  .map(match => match[1])
  .filter(src => src.startsWith('/_expo/'));
if (!buildAssets.length) {
  console.error('[pwa-patch] Could not find the exported Expo JavaScript bundle.');
  process.exit(1);
}
for (const asset of buildAssets) {
  const assetPath = path.join(distDir, asset.replace(/^\/+/, ''));
  if (!fs.existsSync(assetPath)) {
    console.error(`[pwa-patch] Exported app bundle not found: ${asset}`);
    process.exit(1);
  }
}

const serviceWorkerPath = path.join(distDir, 'service-worker.js');
if (!fs.existsSync(serviceWorkerPath)) {
  console.error('[pwa-patch] public/service-worker.js is required for offline PWA support.');
  process.exit(1);
}

const buildVersion = crypto.createHash('sha256').update(html).digest('hex').slice(0, 12);
let serviceWorker = fs.readFileSync(serviceWorkerPath, 'utf8');
serviceWorker = serviceWorker.replace(
  "const BUILD_VERSION = '__BUILD_VERSION__';",
  `const BUILD_VERSION = '${buildVersion}';`,
);
serviceWorker = serviceWorker.replace(
  'const BUILD_ASSETS = [];',
  `const BUILD_ASSETS = ${JSON.stringify(buildAssets)};`,
);
if (serviceWorker.includes('__BUILD_VERSION__') || serviceWorker.includes('const BUILD_ASSETS = [];')) {
  console.error('[pwa-patch] Could not inject the build version or app bundle into the service worker.');
  process.exit(1);
}

fs.writeFileSync(indexPath, html, 'utf8');
fs.writeFileSync(serviceWorkerPath, serviceWorker, 'utf8');
console.log(`[pwa-patch] Prepared installable app shell (${buildAssets.length} bundle(s), build ${buildVersion}).`);
