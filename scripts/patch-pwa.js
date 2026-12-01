/**
 * Post-build script: copies public/ into dist/ and injects PWA meta tags into dist/index.html
 * Run after: npx expo export --platform web
 * Or just use: npm run build
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const distDir = path.join(ROOT, 'dist');
const publicDir = path.join(ROOT, 'public');
const indexPath = path.join(distDir, 'index.html');

// 1. Copy public/ → dist/
function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

copyDir(publicDir, distDir);
console.log('[pwa-patch] Copied public/ → dist/');

// 2. Inject PWA tags into dist/index.html
if (!fs.existsSync(indexPath)) {
  console.error('[pwa-patch] dist/index.html not found. Run expo export first.');
  process.exit(1);
}

let html = fs.readFileSync(indexPath, 'utf8');

if (html.includes('apple-mobile-web-app-capable')) {
  console.log('[pwa-patch] Already patched, skipping HTML injection.');
  process.exit(0);
}

const pwaTags = `
  <!-- Fix browser autofill black/yellow background -->
  <style>
    input:-webkit-autofill,
    input:-webkit-autofill:hover,
    input:-webkit-autofill:focus,
    input:-webkit-autofill:active {
      -webkit-box-shadow: 0 0 0px 1000px #f9fafb inset !important;
      box-shadow: 0 0 0px 1000px #f9fafb inset !important;
      -webkit-text-fill-color: #111827 !important;
      caret-color: #111827 !important;
      transition: background-color 9999s ease-in-out 0s;
    }
    @media (prefers-color-scheme: dark) {
      input:-webkit-autofill,
      input:-webkit-autofill:hover,
      input:-webkit-autofill:focus,
      input:-webkit-autofill:active {
        -webkit-box-shadow: 0 0 0px 1000px #0f172a inset !important;
        box-shadow: 0 0 0px 1000px #0f172a inset !important;
        -webkit-text-fill-color: #f1f5f9 !important;
        caret-color: #f1f5f9 !important;
      }
    }
  </style>

  <!-- PWA Manifest -->
  <link rel="manifest" href="/manifest.json" />

  <!-- iOS / Safari PWA -->
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="Discipline Tracker" />
  <meta name="mobile-web-app-capable" content="yes" />

  <!-- Apple touch icons -->
  <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
  <link rel="apple-touch-icon" sizes="152x152" href="/icons/icon-192x192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
  <link rel="apple-touch-icon" sizes="167x167" href="/icons/icon-192x192.png" />

  <!-- Service Worker Registration -->
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/service-worker.js')
          .then(function (reg) { console.log('[SW] Registered:', reg.scope); })
          .catch(function (err) { console.warn('[SW] Failed:', err); });
      });
    }
  </script>`;

html = html.replace('</head>', pwaTags + '\n</head>');
fs.writeFileSync(indexPath, html, 'utf8');
console.log('[pwa-patch] Injected PWA tags into dist/index.html');
