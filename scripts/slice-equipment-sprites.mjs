#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets', 'aistudio');
const OUT_BASE = path.join(ROOT, 'public', 'equipment');

const PAPERDOLL_SLOTS = [
  { id: 'amulet', x: 16, y: 123, w: 263, h: 261 },
  { id: 'weapon', x: 16, y: 407, w: 263, h: 260 },
  { id: 'ring', x: 16, y: 688, w: 263, h: 262 },
  { id: 'helmet', x: 300, y: 16, w: 263, h: 261 },
  { id: 'armor', x: 300, y: 297, w: 263, h: 262 },
  { id: 'legs', x: 300, y: 580, w: 263, h: 261 },
  { id: 'boots', x: 300, y: 863, w: 263, h: 259 },
  { id: 'backpack', x: 584, y: 123, w: 264, h: 261 },
  { id: 'shield', x: 584, y: 407, w: 264, h: 260 },
  { id: 'ammo', x: 584, y: 688, w: 264, h: 262 },
];

function findAssetFile(prefix, ext) {
  const files = fs.readdirSync(ASSETS_DIR);
  const exact = files.find((f) => f === `${prefix}.${ext}`);
  if (exact) return path.join(ASSETS_DIR, exact);
  const matched = files.find(
    (f) => f.startsWith(`${prefix}_`) && f.endsWith(`.${ext}`),
  );
  return matched ? path.join(ASSETS_DIR, matched) : null;
}

function getImageSize(filePath) {
  const out = execFileSync('identify', ['-format', '%w %h', filePath], {
    encoding: 'utf8',
  }).trim();
  const [w, h] = out.split(/\s+/).map(Number);
  return { w, h };
}

function slicePaperdollSlots() {
  const templatePath =
    findAssetFile('modelo_01', 'jpg') ||
    findAssetFile('modelo_01', 'png') ||
    findAssetFile('image_7b267caf', 'png');
  if (!templatePath) {
    throw new Error('Paperdoll template modelo_01 not found.');
  }
  const slotBgSource =
    findAssetFile('background_slot', 'jpg') ||
    findAssetFile('background_slot', 'png');

  const slotsDir = path.join(OUT_BASE, 'slots');
  fs.mkdirSync(slotsDir, { recursive: true });

  // Save crisp optimized frame for the interactive Paperdoll board
  const frameOutPath = path.join(slotsDir, 'paperdoll-frame.jpg');
  execFileSync('convert', [
    templatePath,
    '-quality',
    '92',
    frameOutPath,
  ]);

  if (slotBgSource) {
    const bgOutPath = path.join(slotsDir, 'slot-bg.jpg');
    execFileSync('convert', [
      slotBgSource,
      '-resize',
      '256x256!',
      '-quality',
      '90',
      bgOutPath,
    ]);
  }

  for (const slot of PAPERDOLL_SLOTS) {
    const outPath = path.join(slotsDir, `${slot.id}.png`);
    execFileSync('convert', [
      templatePath,
      '-crop',
      `${slot.w}x${slot.h}+${slot.x}+${slot.y}`,
      '+repage',
      '-resize',
      '128x128!',
      outPath,
    ]);
  }

  console.log(
    `Extracted ${PAPERDOLL_SLOTS.length} slot icons, paperdoll-frame.jpg, and slot-bg.jpg into ${slotsDir}`,
  );
}

function sliceSlotSprites(slotName, jsonPrefix) {
  const jsonFile = findAssetFile(jsonPrefix, 'json');
  if (!jsonFile) {
    throw new Error(`Coordinates JSON not found for prefix: ${jsonPrefix}`);
  }
  const manifest = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  const outDir = path.join(OUT_BASE, slotName);
  fs.mkdirSync(outDir, { recursive: true });

  let total = 0;
  for (const sheet of manifest.sheets || []) {
    const sheetPath =
      findAssetFile(sheet.sheet_id, 'jpeg') ||
      findAssetFile(sheet.sheet_id, 'png');
    if (!sheetPath) {
      throw new Error(`Sheet image not found for ${sheet.sheet_id}`);
    }
    const { w: sheetW, h: sheetH } = getImageSize(sheetPath);
    const rows = Number(sheet.grid?.rows || 4);
    const cols = Number(sheet.grid?.cols || 4);
    const cellW = Math.floor(sheetW / cols);
    const cellH = Math.floor(sheetH / rows);

    // helmets sheet_2 has white label text printed in the bottom ~22% of every cell
    const effectiveH =
      slotName === 'helmets' && sheet.sheet_id === 'sheet_2'
        ? Math.min(cellH, 172)
        : cellH;

    const fuzzPct = slotName === 'armors' ? '2.5%' : '4.8%';

    for (const item of sheet.items || []) {
      const rowIdx = Number(item.row) - 1;
      const colIdx = Number(item.col) - 1;
      const x = colIdx * cellW;
      const y = rowIdx * cellH;
      const outPath = path.join(outDir, `${item.slug}.png`);

      execFileSync('convert', [
        sheetPath,
        '-crop',
        `${cellW}x${effectiveH}+${x}+${y}`,
        '+repage',
        '-alpha',
        'set',
        '-fuzz',
        fuzzPct,
        '-fill',
        'none',
        '-draw',
        'color 2,2 floodfill',
        '-draw',
        `color ${cellW - 3},2 floodfill`,
        '-draw',
        `color 2,${effectiveH - 3} floodfill`,
        '-draw',
        `color ${cellW - 3},${effectiveH - 3} floodfill`,
        '-trim',
        '+repage',
        '-resize',
        '108x108',
        '-gravity',
        'center',
        '-background',
        'none',
        '-extent',
        '128x128',
        outPath,
      ]);
      total += 1;
    }
  }
  console.log(`Sliced ${total} ${slotName} sprites into ${outDir}`);
}

const args = process.argv.slice(2);
const slotArgIdx = args.indexOf('--slot');
const targetSlot = slotArgIdx !== -1 ? args[slotArgIdx + 1] : 'all';

if (targetSlot === 'all' || targetSlot === 'slots') {
  slicePaperdollSlots();
}
if (targetSlot === 'all' || targetSlot === 'helmets') {
  sliceSlotSprites('helmets', 'helmets');
}
if (targetSlot === 'all' || targetSlot === 'armors' || targetSlot === 'armor') {
  sliceSlotSprites('armors', 'armors');
}
