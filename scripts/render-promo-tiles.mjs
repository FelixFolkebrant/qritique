import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const output = new URL('../docs/store/', import.meta.url);
const logo = await readFile(new URL('../src/assets/logo.svg', import.meta.url), 'utf8');
const logoPaths = logo.slice(logo.indexOf('<path'), logo.lastIndexOf('</svg>'));

const definitions = `
  <filter id="shadow" x="-30%" y="-40%" width="160%" height="200%">
    <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#202820" flood-opacity=".09"/>
  </filter>
  <symbol id="logo" viewBox="0 0 117 37">${logoPaths}</symbol>
  <symbol id="selected-card" viewBox="0 0 460 340">
    <g transform="translate(20 20) rotate(-4 210 150)">
      <rect width="420" height="300" rx="16" fill="white" stroke="#dedfd9" stroke-width="2"/>
      <circle cx="60" cy="60" r="25" fill="#dbe8e1"/>
      <path d="M114 48H310 M114 74H240" stroke="#e5e7e1" stroke-width="14" stroke-linecap="round"/>
      <rect x="34" y="128" width="352" height="122" rx="10" fill="#f0f2ee"/>
      <rect x="53" y="100" width="315" height="150" fill="#016471" fill-opacity=".1" stroke="#016471" stroke-width="4"/>
      <g fill="white" stroke="#016471" stroke-width="2">
        <rect x="46" y="93" width="14" height="14"/>
        <rect x="361" y="93" width="14" height="14"/>
        <rect x="46" y="243" width="14" height="14"/>
        <rect x="361" y="243" width="14" height="14"/>
      </g>
      <path d="M397 240L405 274L412 260L428 257Z" fill="#323330" stroke="white" stroke-width="3"/>
    </g>
  </symbol>
  <symbol id="moved-card" viewBox="0 0 460 340">
    <g transform="translate(28 16) rotate(5 170 110)">
      <rect width="340" height="214" rx="16" fill="none" stroke="#27813c" stroke-opacity=".5" stroke-width="4" stroke-dasharray="12 8"/>
      <g transform="translate(82 50)">
        <rect width="340" height="214" rx="16" fill="white" stroke="#dedfd9" stroke-width="2"/>
        <path d="M44 48H201" stroke="#cfd7ce" stroke-width="14" stroke-linecap="round"/>
        <path d="M44 82H292 M44 116H244" stroke="#e5e7e1" stroke-width="14" stroke-linecap="round"/>
      </g>
    </g>
    <path d="M-16 112Q45 8 124 43M103 24L126 43L98 54" fill="none" stroke="#27813c" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>
  <symbol id="toolbar" viewBox="0 0 460 88">
    <rect x="1" y="1" width="458" height="86" rx="17" fill="#323330" stroke="#555652" stroke-width="2"/>
    <rect x="14" y="14" width="60" height="60" rx="11" fill="#016471"/>
    <g fill="none" stroke="#dededb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M31 30L44 59L49 46L60 42Z" stroke="white"/>
      <rect x="108" y="32" width="26" height="26" rx="1"/>
      <path d="M184 57L188 46L204 32L210 38L194 54ZM201 35L207 41"/>
      <path d="M273 29V59M258 44H288M266 36L273 29L280 36M266 52L273 59L280 52M265 37L258 44L265 51M281 37L288 44L281 51"/>
    </g>
    <path d="M318 22V66" stroke="#555652" stroke-width="2"/>
    <g stroke-width="2">
      <circle cx="348" cy="45" r="12" fill="#016471" stroke="#6caaad"/>
      <circle cx="390" cy="45" r="12" fill="#a32b30" stroke="#c88486"/>
      <circle cx="432" cy="45" r="12" fill="#27813c" stroke="#85b68c"/>
    </g>
  </symbol>`;

function brand(x, y, width) {
  const height = width * (252 / 820);
  return `<g transform="translate(${x} ${y})">
    <rect width="${width}" height="${height}" rx="${width * 0.03}" fill="#323330"/>
    <use href="#logo" x="${width * 0.15}" y="${height * 0.14}" width="${width * 0.7}" height="${height * 0.72}"/>
  </g>`;
}

function note(x, y, width, color, label, body, compact = false) {
  const height = compact ? 48 : 76;
  return `<g transform="translate(${x} ${y})" filter="url(#shadow)">
    <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="${compact ? 8 : 10}" fill="#323330" stroke="#555652"/>
    <circle cx="${compact ? 13 : 20}" cy="${compact ? 14 : 22}" r="${compact ? 3 : 5}" fill="${color}"/>
    <text x="${compact ? 23 : 34}" y="${compact ? 17 : 26}" fill="#aaa" font-size="${compact ? 9 : 12}">${label}</text>
    <text x="${compact ? 10 : 20}" y="${compact ? 36 : 55}" fill="#dededb" font-size="${compact ? 11 : 16}">${body}</text>
  </g>`;
}

function tile(width, height, artwork) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <title>Qritique — visual feedback on websites</title>
    <defs>${definitions}</defs>
    <g font-family="Arial, sans-serif">
      <rect width="${width}" height="${height}" fill="#f5f6f3"/>
      ${artwork.trim()}
    </g>
  </svg>`;
}

const tiles = [
  {
    name: 'chrome-small-440x280',
    width: 440,
    height: 280,
    artwork: `
      <circle cx="-6" cy="-10" r="139" fill="#e7efeb"/>
      <circle cx="464" cy="302" r="143" fill="#e8efed"/>
      ${brand(100, 22, 240)}
      <path d="M49 75H65M57 67V83" stroke="#86b1b5" stroke-width="2" stroke-linecap="round"/>
      <circle cx="384" cy="58" r="4" fill="none" stroke="#c98e90" stroke-width="2"/>
      <path d="M357 99Q365 94 374 100T393 99" fill="none" stroke="#a32b30" stroke-width="2" stroke-linecap="round"/>
      <use href="#selected-card" x="28" y="107" width="146" height="108" filter="url(#shadow)"/>
      <use href="#moved-card" x="261" y="110" width="146" height="108" filter="url(#shadow)"/>
      <path d="M102 199V216" stroke="#016471" stroke-width="1.5"/>
      <path d="M345 197V216" stroke="#27813c" stroke-width="1.5"/>
      <use href="#toolbar" x="159" y="166" width="122" height="24" filter="url(#shadow)"/>
      ${note(18, 216, 194, '#016471', 'Selected area', 'Add more space.', true)}
      ${note(228, 216, 194, '#27813c', 'Moved element', 'Align these elements.', true)}`,
  },
  {
    name: 'chrome-marquee-1400x560',
    width: 1400,
    height: 560,
    artwork: `
      <circle cx="0" cy="-18" r="260" fill="#e7efeb"/>
      <circle cx="1414" cy="576" r="298" fill="#e8efed"/>
      ${brand(450, 174, 500)}
      <path d="M405 103H427M416 92V114" stroke="#86b1b5" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M364 265Q378 258 394 270T424 266T456 269" fill="none" stroke="#a32b30" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="1318" cy="96" r="6" fill="none" stroke="#c98e90" stroke-width="2.5"/>
      <use href="#selected-card" x="65" y="106" width="294" height="217" filter="url(#shadow)"/>
      <use href="#moved-card" x="1040" y="102" width="294" height="217" filter="url(#shadow)"/>
      <path d="M213 292V359" stroke="#016471" stroke-width="2"/>
      <path d="M1200 289V359" stroke="#27813c" stroke-width="2"/>
      ${note(36, 359, 350, '#016471', 'Selected area', 'Add more space around this image.')}
      ${note(1014, 359, 350, '#27813c', 'Moved element', 'Align this with the image on the left.')}
      <use href="#toolbar" x="560" y="395" width="280" height="54" filter="url(#shadow)"/>`,
  },
];

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  for (const { name, width, height, artwork } of tiles) {
    const svg = tile(width, height, artwork);
    await writeFile(new URL(`${name}.svg`, output), svg);
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(
      `<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block}</style>${svg}`,
    );
    await page.screenshot({
      path: fileURLToPath(new URL(`${name}.png`, output)),
      omitBackground: false,
    });
    await page.close();
    console.log(`${name}.png: ${width} × ${height}`);
  }
} finally {
  await browser.close();
}
