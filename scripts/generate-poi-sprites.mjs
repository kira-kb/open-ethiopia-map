/**
 * Generate the self-hosted POI sprite used by MapLibre symbol layers.
 *
 * Run manually with: node scripts/generate-poi-sprites.mjs
 * sharp is resolved from web/node_modules (it ships with Next.js) so this
 * script does not add a new runtime dependency to the map service.
 */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sharpPath = require.resolve("sharp", { paths: [path.join(root, "web")] });
const sharp = require(sharpPath);

const ICON_W = 44;
const ICON_H = 52;
const COLUMNS = 7;
const PIXEL_RATIO = 2;

const colors = {
  hospital: "#ef4444",
  pharmacy: "#10b981",
  school: "#3b82f6",
  university: "#6366f1",
  bus: "#0ea5e9",
  airport: "#0284c7",
  attraction: "#a855f7",
  worship: "#8b5cf6",
  bank: "#059669",
  atm: "#10b981",
  hotel: "#7c3aed",
  restaurant: "#f97316",
  cafe: "#fb923c",
  fast_food: "#f97316",
  fuel: "#0ea5e9",
  shop: "#ec4899",
  supermarket: "#db2777",
  office: "#0d9488",
  parking: "#2563eb",
  police: "#1d4ed8",
  post: "#0284c7",
  library: "#4f46e5",
  cinema: "#e11d48",
  car: "#64748b",
  train: "#0891b2",
  gate: "#64748b",
  building: "#64748b",
  poi: "#6b7280",
};

const glyphs = {
  hospital: '<path d="M-3 -10 H3 V-3 H10 V3 H3 V10 H-3 V3 H-10 V-3 H-3 Z" fill="#fff"/>',
  pharmacy:
    '<g transform="rotate(-35)"><rect x="-11" y="-4" width="22" height="8" rx="4" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M0 -4 V4" stroke="#fff" stroke-width="2.4"/></g>',
  school:
    '<path d="M-10 -6 L0 -2 L10 -6 V7 L0 11 L-10 7 Z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><path d="M0 -2 V11" stroke="#fff" stroke-width="2"/>',
  university:
    '<path d="M-12 -3 L0 -9 L12 -3 L0 3 Z" fill="#fff"/><path d="M-8 1 V6 Q0 12 8 6 V1" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
  bus:
    '<rect x="-10" y="-9" width="20" height="15" rx="3" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-10 0 H10" stroke="#fff" stroke-width="2"/><circle cx="-6" cy="9" r="2" fill="#fff"/><circle cx="6" cy="9" r="2" fill="#fff"/>',
  airport:
    '<path d="M0 -11 C2 -11 3 -8 3 -4 L11 2 V6 L3 3 L2 9 L5 12 V14 L0 12 L-5 14 V12 L-2 9 L-3 3 L-11 6 V2 L-3 -4 C-3 -8 -2 -11 0 -11 Z" fill="#fff"/>',
  attraction:
    '<path d="M0 -11 L3 -4 L11 -3 L5 2 L7 10 L0 6 L-7 10 L-5 2 L-11 -3 L-3 -4 Z" fill="#fff"/>',
  worship:
    '<path d="M-9 8 V-3 L0 -9 L9 -3 V8 Z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><path d="M0 -12 V-6 M-3 -9 H3" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
  bank:
    '<path d="M-11 -3 L0 -9 L11 -3 Z" fill="#fff"/><path d="M-9 8 H9 M-7 -1 V8 M-2 -1 V8 M3 -1 V8 M8 -1 V8" stroke="#fff" stroke-width="2"/>',
  atm:
    '<rect x="-10" y="-9" width="20" height="18" rx="2" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-6 -4 H6 M-6 1 H6" stroke="#fff" stroke-width="2"/><circle cx="0" cy="6" r="1.5" fill="#fff"/>',
  hotel:
    '<path d="M-11 3 H11 V9 M-11 3 V-4 H11 V3 M-11 -4 V-8 H-6 V-4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  restaurant:
    '<path d="M-7 -9 V-2 M-3 -9 V-2 M-7 -2 A3 3 0 0 0 -3 -2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M-5 -2 V10" stroke="#fff" stroke-width="2"/><path d="M6 -9 C9 -6 9 0 6 3 V10" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
  cafe:
    '<path d="M-9 -5 H6 V3 Q6 8 1 8 H-4 Q-9 8 -9 3 Z" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M6 -3 H9 Q12 -3 12 0 Q12 3 9 3 H6" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-5 -10 V-7 M0 -10 V-7 M5 -10 V-7" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
  fast_food:
    '<path d="M-11 -4 Q0 -12 11 -4" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M-11 0 H11 M-10 5 H10" stroke="#fff" stroke-width="2.2"/><path d="M-9 9 Q0 13 9 9" fill="none" stroke="#fff" stroke-width="2.2"/>',
  fuel:
    '<rect x="-9" y="-9" width="14" height="18" rx="2" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-9 0 H5" stroke="#fff" stroke-width="2"/><path d="M5 -4 H10 V6 Q10 9 7 9" fill="none" stroke="#fff" stroke-width="2"/>',
  shop:
    '<path d="M-9 -3 H9 L11 9 H-11 Z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><path d="M-4 -3 V-7 A4 4 0 0 1 4 -7 V-3" fill="none" stroke="#fff" stroke-width="2.2"/>',
  supermarket:
    '<path d="M-10 -6 H-7 L-4 5 H8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M-4 0 H11 L9 5" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="-3" cy="9" r="2" fill="#fff"/><circle cx="8" cy="9" r="2" fill="#fff"/>',
  office:
    '<rect x="-9" y="-10" width="18" height="20" rx="1" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-4 -10 V10 M4 -10 V10 M-9 -4 H-4 M4 -4 H9 M-9 3 H-4 M4 3 H9" stroke="#fff" stroke-width="1.8"/>',
  parking:
    '<path d="M-5 10 V-10 H2 Q9 -10 9 -3 Q9 4 2 4 H-5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  police:
    '<path d="M0 -11 L10 -6 V1 Q10 8 0 12 Q-10 8 -10 1 V-6 Z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><path d="M-4 0 L-1 3 L5 -3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  post:
    '<rect x="-11" y="-7" width="22" height="15" rx="2" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-11 -6 L0 2 L11 -6" fill="none" stroke="#fff" stroke-width="2.2"/>',
  library:
    '<path d="M0 -6 Q-5 -10 -11 -7 V7 Q-5 4 0 8 Q5 4 11 7 V-7 Q5 -10 0 -6 Z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><path d="M0 -6 V8" stroke="#fff" stroke-width="2"/>',
  cinema:
    '<rect x="-10" y="-8" width="20" height="16" rx="1" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-6 -8 V8 M6 -8 V8" stroke="#fff" stroke-width="1.8"/><path d="M-9 -5 H-7 M-9 0 H-7 M-9 5 H-7 M7 -5 H9 M7 0 H9 M7 5 H9" stroke="#fff" stroke-width="1.8"/>',
  car:
    '<path d="M-11 2 H11 V8 H-11 Z M-8 2 L-5 -5 H5 L8 2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><circle cx="-6" cy="8" r="2" fill="#fff"/><circle cx="6" cy="8" r="2" fill="#fff"/>',
  train:
    '<rect x="-8" y="-10" width="16" height="15" rx="3" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-8 -2 H8 M-4 10 L-6 13 M4 10 L6 13" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="-4" cy="3" r="1.3" fill="#fff"/><circle cx="4" cy="3" r="1.3" fill="#fff"/>',
  gate:
    '<path d="M-10 9 V-3 Q-10 -11 0 -11 Q10 -11 10 -3 V9 M-4 9 V-2 H4 V9" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>',
  building:
    '<rect x="-9" y="-9" width="18" height="18" rx="1" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M-9 0 H9 M-4 -9 V0 M4 -9 V0 M-4 0 V9 M4 0 V9" stroke="#fff" stroke-width="1.8"/>',
  poi:
    '<path d="M0 -11 C6 -11 10 -7 10 -1 C10 6 0 12 0 12 C0 12 -10 6 -10 -1 C-10 -7 -6 -11 0 -11 Z" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="0" cy="-1" r="2.5" fill="#fff"/>',
};

function iconSvg(name) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_W}" height="${ICON_H}" viewBox="0 0 ${ICON_W} ${ICON_H}">
  <path d="M22 1 C11.2 1 2 10.2 2 21 C2 34 22 51 22 51 C22 51 42 34 42 21 C42 10.2 32.8 1 22 1 Z" fill="${colors[name]}" stroke="#ffffff" stroke-opacity="0.92" stroke-width="1.6"/>
  <g transform="translate(22,20)">${glyphs[name]}</g>
</svg>`;
}

const names = Object.keys(glyphs);
const rows = Math.ceil(names.length / COLUMNS);
const sheetWidth = COLUMNS * ICON_W;
const sheetHeight = rows * ICON_H;
const composites = [];
const json = {};

for (const [index, name] of names.entries()) {
  const x = (index % COLUMNS) * ICON_W;
  const y = Math.floor(index / COLUMNS) * ICON_H;
  const input = await sharp(Buffer.from(iconSvg(name))).png().toBuffer();
  composites.push({ input, left: x, top: y });
  json[name] = {
    width: ICON_W,
    height: ICON_H,
    x,
    y,
    pixelRatio: PIXEL_RATIO,
  };
}

const png = await sharp({
  create: { width: sheetWidth, height: sheetHeight, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .composite(composites)
  .png()
  .toBuffer();

const outDir = path.join(root, "assets", "sprites");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "poi.png"), png);
fs.writeFileSync(path.join(outDir, "poi.json"), `${JSON.stringify(json, null, 2)}\n`);

console.log(`Generated ${names.length} POI icons in assets/sprites/poi.png (${sheetWidth}x${sheetHeight})`);
