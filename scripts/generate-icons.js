import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const publicDir = path.resolve('public');
const assetsDir = path.resolve('public/assets');

if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });
if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });

// Controller SVG definition
function getControllerSvg(controllerScale, controllerX, controllerY, glowColor = '#00F0FF') {
  return `
    <g transform="translate(${controllerX}, ${controllerY}) scale(${controllerScale})">
      <!-- Glow effect -->
      <filter id="controllerGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>

      <!-- Controller definition -->
      <defs>
        <linearGradient id="controllerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#FFFFFF" />
          <stop offset="100%" stop-color="#E2E8F0" />
        </linearGradient>

        <linearGradient id="cyanAccent" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#00F0FF" />
          <stop offset="100%" stop-color="#0080FF" />
        </linearGradient>

        <mask id="controllerHoles">
          <rect x="0" y="0" width="100" height="65" fill="#FFFFFF" />
          <!-- D-Pad (Left side) -->
          <rect x="17" y="27" width="14" height="4" rx="1" fill="#000000" />
          <rect x="22" y="22" width="4" height="14" rx="1" fill="#000000" />
          <circle cx="24" cy="29" r="1.2" fill="#FFFFFF" />

          <!-- Three Micro Indicator Lights (Center top row) -->
          <rect x="41" y="20" width="3" height="3" rx="0.5" fill="#000000" />
          <rect x="48.5" y="20" width="3" height="3" rx="0.5" fill="#000000" />
          <rect x="56" y="20" width="3" height="3" rx="0.5" fill="#000000" />

          <!-- Select and Start buttons (Center) -->
          <rect x="40" y="32" width="7" height="3.5" rx="1.5" transform="rotate(-15 40 32)" fill="#000000" />
          <rect x="53" y="30" width="7" height="3.5" rx="1.5" transform="rotate(-15 53 30)" fill="#000000" />

          <!-- Jumbo Action Button / Thumbstick Group (Right side) -->
          <circle cx="74" cy="29" r="9" fill="#000000" />
          <circle cx="74" cy="29" r="6.2" fill="#FFFFFF" />
          <circle cx="74" cy="29" r="2.8" fill="#000000" />
        </mask>
      </defs>

      <!-- Top Cartridge bar/slot connector -->
      <rect x="36" y="2" width="28" height="5" rx="1.5" fill="url(#cyanAccent)" />
      <rect x="42" y="6" width="3" height="4" fill="url(#cyanAccent)" />
      <rect x="55" y="6" width="3" height="4" fill="url(#cyanAccent)" />

      <!-- Main Controller Body -->
      <path
        d="M 22,10 
           C 22,10 32,9 50,9 
           C 68,9 78,10 78,10 
           C 88,10 97,18 97,30 
           C 97,43 83,55 75,55 
           C 69,55 62,44 50,44 
           C 38,44 31,55 25,55 
           C 17,55 3,43 3,30 
           C 3,18 12,10 22,10 Z"
        fill="url(#controllerGrad)"
        mask="url(#controllerHoles)"
      />
    </g>
  `;
}

// Generate base standard icon SVG (512x512)
function generateStandardIconSvg(size = 512) {
  // Controller is 100 wide x 65 high
  const scale = (size * 0.58) / 100; // width ~ 297px
  const ctrlW = 100 * scale;
  const ctrlH = 65 * scale;
  const x = (size - ctrlW) / 2;
  const y = (size - ctrlH) / 2 - size * 0.04;

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <radialGradient id="bgGlow" cx="50%" cy="48%" r="50%">
      <stop offset="0%" stop-color="#00F0FF" stop-opacity="0.22" />
      <stop offset="60%" stop-color="#00F0FF" stop-opacity="0.04" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="brandLinear" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="70%" stop-color="#E2E8F0" />
      <stop offset="100%" stop-color="#00F0FF" />
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect width="${size}" height="${size}" rx="${size * 0.18}" fill="#0B0B0F" />
  
  <!-- Subtle border highlight -->
  <rect x="2" y="2" width="${size - 4}" height="${size - 4}" rx="${size * 0.18}" fill="none" stroke="#00F0FF" stroke-opacity="0.3" stroke-width="2" />

  <!-- Ambient radial cyan glow behind controller -->
  <circle cx="${size / 2}" cy="${size * 0.46}" r="${size * 0.38}" fill="url(#bgGlow)" />

  <!-- ZeroLag Handcrafted Vector Controller -->
  ${getControllerSvg(scale, x, y)}

  <!-- ZEROLAG brand text below controller -->
  <text 
    x="${size / 2}" 
    y="${size * 0.84}" 
    font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" 
    font-weight="900" 
    font-size="${size * 0.088}" 
    letter-spacing="${size * 0.012}" 
    text-anchor="middle" 
    fill="url(#brandLinear)"
  >ZERO<tspan fill="#00F0FF">LAG</tspan></text>
</svg>
`;
}

// Generate maskable icon SVG (512x512)
// For maskable icon:
// Must have full-bleed background (no rounded corners, fill 100% of the canvas with solid background)
// All essential content must fit inside the 80% circle (safe zone, diameter = 409px, margin = 51px)
function generateMaskableIconSvg(size = 512) {
  // Controller scaled to comfortably fit inside safe zone
  const scale = (size * 0.46) / 100; // width ~ 235px
  const ctrlW = 100 * scale;
  const ctrlH = 65 * scale;
  const x = (size - ctrlW) / 2;
  const y = (size - ctrlH) / 2 - size * 0.035;

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <radialGradient id="bgGlowMask" cx="50%" cy="48%" r="45%">
      <stop offset="0%" stop-color="#00F0FF" stop-opacity="0.25" />
      <stop offset="60%" stop-color="#00F0FF" stop-opacity="0.05" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="brandLinearMask" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="70%" stop-color="#E2E8F0" />
      <stop offset="100%" stop-color="#00F0FF" />
    </linearGradient>
  </defs>

  <!-- Full bleed background without radius for maskable safe padding -->
  <rect width="${size}" height="${size}" fill="#0B0B0F" />

  <!-- Ambient radial cyan glow behind controller within safe zone -->
  <circle cx="${size / 2}" cy="${size * 0.46}" r="${size * 0.32}" fill="url(#bgGlowMask)" />

  <!-- ZeroLag Controller inside safe zone -->
  ${getControllerSvg(scale, x, y)}

  <!-- ZEROLAG brand text inside safe zone -->
  <text 
    x="${size / 2}" 
    y="${size * 0.77}" 
    font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" 
    font-weight="900" 
    font-size="${size * 0.076}" 
    letter-spacing="${size * 0.01}" 
    text-anchor="middle" 
    fill="url(#brandLinearMask)"
  >ZERO<tspan fill="#00F0FF">LAG</tspan></text>
</svg>
`;
}

async function buildIcons() {
  const stdSvg = generateStandardIconSvg(512);
  const maskSvg = generateMaskableIconSvg(512);

  // Save SVG
  fs.writeFileSync(path.join(publicDir, 'icon.svg'), stdSvg.trim());

  console.log('Generating PNG icons from SVG...');

  // 1. pwa-512x512.png
  await sharp(Buffer.from(stdSvg))
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-512x512.png'));
  console.log('✓ pwa-512x512.png');

  // 2. pwa-192x192.png
  await sharp(Buffer.from(stdSvg))
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'pwa-192x192.png'));
  console.log('✓ pwa-192x192.png');

  // 3. pwa-maskable-512x512.png
  await sharp(Buffer.from(maskSvg))
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-maskable-512x512.png'));
  console.log('✓ pwa-maskable-512x512.png');

  // 4. pwa-maskable-192x192.png
  await sharp(Buffer.from(maskSvg))
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'pwa-maskable-192x192.png'));
  console.log('✓ pwa-maskable-192x192.png');

  // 5. apple-touch-icon.png (180x180)
  await sharp(Buffer.from(stdSvg))
    .resize(180, 180)
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('✓ apple-touch-icon.png');

  // 6. favicon-32x32.png
  await sharp(Buffer.from(stdSvg))
    .resize(32, 32)
    .png()
    .toFile(path.join(publicDir, 'favicon-32x32.png'));
  console.log('✓ favicon-32x32.png');

  // 7. favicon-16x16.png
  await sharp(Buffer.from(stdSvg))
    .resize(16, 16)
    .png()
    .toFile(path.join(publicDir, 'favicon-16x16.png'));
  console.log('✓ favicon-16x16.png');

  // 8. zerolag-logo.png in public/assets/ (needed for og:image and legacy manifest reference)
  await sharp(Buffer.from(stdSvg))
    .resize(512, 512)
    .png()
    .toFile(path.join(assetsDir, 'zerolag-logo.png'));
  console.log('✓ public/assets/zerolag-logo.png');

  // 9. favicon.ico
  await sharp(Buffer.from(stdSvg))
    .resize(48, 48)
    .png()
    .toFile(path.join(publicDir, 'favicon.ico'));
  console.log('✓ favicon.ico');

  console.log('All icons generated successfully!');
}

buildIcons().catch(err => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
