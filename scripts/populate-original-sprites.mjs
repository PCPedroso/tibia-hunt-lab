#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.join(process.cwd(), 'data', 'equipment');
const SLOTS = [
  'helmets',
  'armors',
  'legs',
  'boots',
  'weapons',
  'shields',
  'rings',
  'amulets',
  'backpacks',
  'ammo',
];

const POTION_NAMES = [
  'Mana Potion',
  'Strong Mana Potion',
  'Great Mana Potion',
  'Ultimate Mana Potion',
  'Health Potion',
  'Strong Health Potion',
  'Great Health Potion',
  'Ultimate Health Potion',
  'Supreme Health Potion',
  'Great Spirit Potion',
  'Ultimate Spirit Potion',
];

function normalizeFileTitle(name) {
  return name
    .replace(/\s*\((?:Overcharged|Heavily Charged|Charged|Equipped|Axe|Club|Distance|Magic|Sword|Fist)\)\s*/gi, '')
    .replace(/\bOf The\b/g, 'of the')
    .replace(/\bOf\b/g, 'of')
    .replace(/\bThe\b/g, 'the')
    .trim();
}

async function fetchImageInfoBatch(fileTitles) {
  const map = new Map();
  for (let i = 0; i < fileTitles.length; i += 45) {
    const chunk = fileTitles.slice(i, i + 45);
    const url =
      'https://tibia.fandom.com/api.php?action=query&titles=' +
      encodeURIComponent(chunk.join('|')) +
      '&prop=imageinfo&iiprop=url&redirects=1&format=json';
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const redirects = new Map();
      for (const r of data?.query?.redirects ?? []) {
        redirects.set(r.to, r.from);
      }
      const normalized = new Map();
      for (const n of data?.query?.normalized ?? []) {
        normalized.set(n.to, n.from);
      }
      for (const page of Object.values(data?.query?.pages ?? {})) {
        const imgUrl = page?.imageinfo?.[0]?.url;
        if (!imgUrl || !page.title) continue;
        map.set(page.title, imgUrl);
        if (redirects.has(page.title)) {
          map.set(redirects.get(page.title), imgUrl);
        }
        if (normalized.has(page.title)) {
          map.set(normalized.get(page.title), imgUrl);
        }
      }
    } catch {
      // Ignore transient network errors per chunk
    }
  }
  return map;
}

async function run() {
  const allItemsByFile = new Map();
  const candidateTitles = new Set();

  for (const file of SLOTS) {
    const fullPath = path.join(DATA_DIR, `${file}.json`);
    const items = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    allItemsByFile.set(fullPath, items);
    for (const item of items) {
      if (item.originalSpriteUrl) continue;
      const base = normalizeFileTitle(item.name);
      candidateTitles.add(`File:${item.name}.gif`);
      if (base !== item.name) {
        candidateTitles.add(`File:${base}.gif`);
      }
    }
  }

  for (const potionName of POTION_NAMES) {
    candidateTitles.add(`File:${potionName}.gif`);
  }

  if (candidateTitles.size > 0) {
    console.log(`Querying TibiaWiki imageinfo for ${candidateTitles.size} sprite titles...`);
  }
  const resolved = candidateTitles.size > 0 ? await fetchImageInfoBatch(Array.from(candidateTitles)) : new Map();

  let totalItems = 0;
  let totalWithOriginal = 0;

  for (const [fullPath, items] of allItemsByFile.entries()) {
    let fileMatched = 0;
    for (const item of items) {
      totalItems += 1;
      if (!item.originalSpriteUrl) {
        const base = normalizeFileTitle(item.name);
        const url =
          resolved.get(`File:${item.name}.gif`) ??
          resolved.get(`File:${base}.gif`) ??
          null;
        if (url) {
          item.originalSpriteUrl = url;
        }
      }
      if (item.originalSpriteUrl) {
        fileMatched += 1;
        totalWithOriginal += 1;
      }
    }
    fs.writeFileSync(fullPath, JSON.stringify(items, null, 2));
    console.log(
      `${path.basename(fullPath)}: ${fileMatched}/${items.length} items have original TibiaWiki sprites`,
    );
  }

  console.log('\nPotion original sprite URLs:');
  for (const potionName of POTION_NAMES) {
    console.log(`  ${potionName}: ${resolved.get(`File:${potionName}.gif`) ?? 'NOT FOUND'}`);
  }

  console.log(`\nDone: ${totalWithOriginal}/${totalItems} total equipment items have original TibiaWiki sprites.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
