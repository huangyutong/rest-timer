import { cpSync, copyFileSync, existsSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';

const BROWSER_DIR = 'dist/rest-timer/browser';
const SRC_VIDEOS_DIR = 'extension-assets/videos';
const DEST_VIDEOS_DIR = join(BROWSER_DIR, 'videos');
const SRC_SOUNDS_DIR = 'extension-assets/sounds';
const DEST_SOUNDS_DIR = join(BROWSER_DIR, 'sounds');

const scriptMap = {
  'background/service-worker.js': 'background.js',
  'content/cat-overlay.js':       'content.js',
};

let hasError = false;

for (const [src, dest] of Object.entries(scriptMap)) {
  const srcPath  = join(BROWSER_DIR, src);
  const destPath = join(BROWSER_DIR, dest);
  if (existsSync(srcPath)) {
    copyFileSync(srcPath, destPath);
    console.log(`✓ ${src} → ${dest}`);
  } else {
    console.error(`✗ Missing: ${srcPath}`);
    hasError = true;
  }
}

if (hasError) {
  console.error('\nBuild failed: some extension scripts were not compiled.');
  process.exit(1);
}

// Videos
rmSync(DEST_VIDEOS_DIR, { recursive: true, force: true });
mkdirSync(DEST_VIDEOS_DIR, { recursive: true });
if (existsSync(SRC_VIDEOS_DIR)) {
  cpSync(SRC_VIDEOS_DIR, DEST_VIDEOS_DIR, { recursive: true });
  console.log('✓ extension-assets/videos → videos');
}

// Sounds
rmSync(DEST_SOUNDS_DIR, { recursive: true, force: true });
mkdirSync(DEST_SOUNDS_DIR, { recursive: true });
if (existsSync(SRC_SOUNDS_DIR)) {
  cpSync(SRC_SOUNDS_DIR, DEST_SOUNDS_DIR, { recursive: true });
  console.log('✓ extension-assets/sounds → sounds');
} else {
  console.log('⚠ extension-assets/sounds not found — skipping (no sound files yet)');
}

console.log('\n✓ Extension ready → dist/rest-timer/browser');
console.log('  Load this folder in chrome://extensions (Developer mode)');
