#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets', 'aistudio');
const DATA_DIR = path.join(ROOT, 'data', 'equipment');

const TITLE_ALIASES = {
  'Mining Helmet (Budrik)': 'Mining Helmet',
  'Light Bandana': 'Bandana',
  'Enchanted Werewolf Helmet (Axe)': 'Werewolf Helmet',
  'Enchanted Werewolf Helmet (Club)': 'Werewolf Helmet',
  'Enchanted Werewolf Helmet (Distance)': 'Werewolf Helmet',
  'Enchanted Werewolf Helmet (Fist)': 'Werewolf Helmet',
  'Enchanted Werewolf Helmet (Magic)': 'Werewolf Helmet',
  'Enchanted Werewolf Helmet (Sword)': 'Werewolf Helmet',
  'Full Helmet of the Ancients': 'Helmet of the Ancients',
  'Broken Visor': 'Broken Visor',
  'Ferumbras\' Candy Hat': 'Ferumbras\' Candy Hat',
  'Odd Hat': 'Odd Hat',
  'Rusty Winged Helmet': 'Winged Helmet',
  'Coned Hat of Enlightenment': 'Coned Hat of Enlightenment',
  'Helmet of The Lost': 'Helmet of the Lost',
};

function findJsonFile(prefix) {
  const files = fs.readdirSync(ASSETS_DIR);
  const exact = files.find((f) => f === `${prefix}.json`);
  if (exact) return path.join(ASSETS_DIR, exact);
  const matched = files.find(
    (f) => f.startsWith(`${prefix}_`) && f.endsWith('.json'),
  );
  return matched ? path.join(ASSETS_DIR, matched) : null;
}

function extractField(wikitext, fieldName) {
  const re = new RegExp(`\\|\\s*${fieldName}\\s*=\\s*([^\\n|}]*)`, 'i');
  const m = wikitext.match(re);
  if (!m) return '';
  return m[1]
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, '$1')
    .trim();
}

function parseNumber(raw, fallback = 0) {
  if (!raw || raw === '--' || raw === '?' || raw.toLowerCase() === 'unknown') {
    return fallback;
  }
  const m = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? Number.parseFloat(m[0]) : fallback;
}

function parseResist(raw) {
  const resist = {};
  if (!raw) return resist;
  const parts = raw.split(',');
  for (const part of parts) {
    const m = part.match(
      /(physical|fire|ice|energy|earth|death|holy|lifedrain|manadrain|drowning)\s*([+-]?\d+(?:\.\d+)?)\s*%?/i,
    );
    if (!m) continue;
    const keyMap = {
      physical: 'Physical',
      fire: 'Fire',
      ice: 'Ice',
      energy: 'Energy',
      earth: 'Earth',
      death: 'Death',
      holy: 'Holy',
      lifedrain: 'LifeDrain',
      manadrain: 'ManaDrain',
      drowning: 'Drowning',
    };
    const norm = keyMap[m[1].toLowerCase()];
    const val = Number.parseFloat(m[2]);
    if (norm && Number.isFinite(val) && val !== 0) {
      resist[norm] = val;
    }
  }
  return resist;
}

function parseAttrib(raw) {
  const bonuses = {};
  if (!raw) return bonuses;
  const segments = raw.split(',').map((s) => s.trim());
  for (const seg of segments) {
    let m;
    if ((m = seg.match(/magic level\s*([+-]\d+)/i))) {
      bonuses.magicLevel = (bonuses.magicLevel || 0) + Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/distance fighting\s*([+-]\d+)/i))) {
      bonuses.distanceSkill =
        (bonuses.distanceSkill || 0) + Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/sword fighting\s*([+-]\d+)/i))) {
      bonuses.swordSkill =
        (bonuses.swordSkill || 0) + Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/axe fighting\s*([+-]\d+)/i))) {
      bonuses.axeSkill = (bonuses.axeSkill || 0) + Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/club fighting\s*([+-]\d+)/i))) {
      bonuses.clubSkill = (bonuses.clubSkill || 0) + Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/fist fighting\s*([+-]\d+)/i))) {
      bonuses.fistSkill = (bonuses.fistSkill || 0) + Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/shielding\s*([+-]\d+)/i))) {
      bonuses.shielding = (bonuses.shielding || 0) + Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/(\d+)\s*damage reflection/i))) {
      bonuses.damageReflection = Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/speed\s*([+-]\d+)/i))) {
      bonuses.speed = Number.parseInt(m[1], 10);
    } else if ((m = seg.match(/critical hit chance\s*([+-]\d+(?:\.\d+)?)%/i))) {
      bonuses.critChancePct = Number.parseFloat(m[1]);
    } else if ((m = seg.match(/critical extra damage\s*([+-]\d+(?:\.\d+)?)%/i))) {
      bonuses.critExtraDmgPct = Number.parseFloat(m[1]);
    } else if ((m = seg.match(/mana leech amount\s*([+-]\d+(?:\.\d+)?)%/i))) {
      bonuses.manaLeechPct = Number.parseFloat(m[1]);
    } else if ((m = seg.match(/life leech amount\s*([+-]\d+(?:\.\d+)?)%/i))) {
      bonuses.lifeLeechPct = Number.parseFloat(m[1]);
    }
  }
  return bonuses;
}

function parseVocations(raw) {
  const lower = (raw || '').toLowerCase();
  if (
    !lower ||
    lower === '--' ||
    lower === 'all' ||
    lower.includes('everyone') ||
    lower.includes('any') ||
    lower.includes('none')
  ) {
    return ['ms', 'ed', 'ek', 'rp', 'em'];
  }
  const vocs = new Set();
  if (lower.includes('sorcerer')) vocs.add('ms');
  if (lower.includes('druid')) vocs.add('ed');
  if (lower.includes('knight')) vocs.add('ek');
  if (lower.includes('paladin')) vocs.add('rp');
  if (lower.includes('monk')) vocs.add('em');
  if (vocs.size === 0) return ['ms', 'ed', 'ek', 'rp', 'em'];
  return Array.from(vocs);
}

// Explicit Tibia overrides for enchanted variants whose stats differ from base item
function applyVariantOverrides(name, item) {
  if (name === 'Enchanted Werewolf Helmet (Axe)') {
    item.armor = 9;
    item.bonuses = { axeSkill: 1 };
    item.vocations = ['ek'];
    item.levelRequired = 150;
    item.imbueSlots = 2;
    item.upgradeClass = 2;
  } else if (name === 'Enchanted Werewolf Helmet (Club)') {
    item.armor = 9;
    item.bonuses = { clubSkill: 1 };
    item.vocations = ['ek'];
    item.levelRequired = 150;
    item.imbueSlots = 2;
    item.upgradeClass = 2;
  } else if (name === 'Enchanted Werewolf Helmet (Sword)') {
    item.armor = 9;
    item.bonuses = { swordSkill: 1 };
    item.vocations = ['ek'];
    item.levelRequired = 150;
    item.imbueSlots = 2;
    item.upgradeClass = 2;
  } else if (name === 'Enchanted Werewolf Helmet (Distance)') {
    item.armor = 9;
    item.bonuses = { distanceSkill: 1 };
    item.vocations = ['rp'];
    item.levelRequired = 150;
    item.imbueSlots = 2;
    item.upgradeClass = 2;
  } else if (name === 'Enchanted Werewolf Helmet (Fist)') {
    item.armor = 9;
    item.bonuses = { fistSkill: 1 };
    item.vocations = ['em'];
    item.levelRequired = 150;
    item.imbueSlots = 2;
    item.upgradeClass = 2;
  } else if (name === 'Enchanted Werewolf Helmet (Magic)') {
    item.armor = 9;
    item.bonuses = { magicLevel: 1 };
    item.vocations = ['ms', 'ed'];
    item.levelRequired = 150;
    item.imbueSlots = 2;
    item.upgradeClass = 2;
  } else if (name === 'Full Helmet of the Ancients') {
    item.armor = 11;
    item.imbueSlots = 0;
    item.upgradeClass = 2;
    item.vocations = ['ms', 'ed', 'ek', 'rp', 'em'];
  } else if (name === 'Coned Hat of Enlightenment') {
    item.armor = item.armor || 5;
    item.bonuses = Object.keys(item.bonuses).length ? item.bonuses : { magicLevel: 1 };
    item.vocations = ['ms', 'ed'];
  }
  return item;
}

async function fetchWikiBatch(titles) {
  const url =
    'https://tibia.fandom.com/api.php?action=query&titles=' +
    encodeURIComponent(titles.join('|')) +
    '&prop=revisions&rvprop=content&rvslots=main&format=json&redirects=1';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'TibiaHuntLab/1.0 EquipmentCatalogBuilder' },
  });
  if (!res.ok) {
    throw new Error(`TibiaWiki API HTTP ${res.status}`);
  }
  const data = await res.json();
  const redirectMap = new Map();
  for (const r of data.query?.redirects || []) {
    redirectMap.set(r.from, r.to);
  }
  const normalizedMap = new Map();
  for (const n of data.query?.normalized || []) {
    normalizedMap.set(n.from, n.to);
  }
  const pagesByTitle = new Map();
  for (const page of Object.values(data.query?.pages || {})) {
    if (page.missing !== undefined) continue;
    const wt = page.revisions?.[0]?.slots?.main?.['*'] || '';
    if (wt) pagesByTitle.set(page.title, wt);
  }
  return { pagesByTitle, redirectMap, normalizedMap };
}

async function buildCatalog(slot, jsonPrefix) {
  const jsonFile = findJsonFile(jsonPrefix);
  if (!jsonFile) {
    throw new Error(`Manifest JSON not found for ${jsonPrefix}`);
  }
  const manifest = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  const rawItems = [];
  for (const sheet of manifest.sheets || []) {
    for (const item of sheet.items || []) {
      rawItems.push(item);
    }
  }

  const wikiTitles = Array.from(
    new Set(rawItems.map((i) => TITLE_ALIASES[i.name] || i.name)),
  );

  const combinedPages = new Map();
  const combinedRedirects = new Map();
  const combinedNormalized = new Map();

  for (let i = 0; i < wikiTitles.length; i += 35) {
    const batch = wikiTitles.slice(i, i + 35);
    const { pagesByTitle, redirectMap, normalizedMap } =
      await fetchWikiBatch(batch);
    for (const [k, v] of pagesByTitle) combinedPages.set(k, v);
    for (const [k, v] of redirectMap) combinedRedirects.set(k, v);
    for (const [k, v] of normalizedMap) combinedNormalized.set(k, v);
  }

  const catalog = [];
  const unmatched = [];

  for (const entry of rawItems) {
    let targetTitle = TITLE_ALIASES[entry.name] || entry.name;
    if (combinedNormalized.has(targetTitle)) {
      targetTitle = combinedNormalized.get(targetTitle);
    }
    if (combinedRedirects.has(targetTitle)) {
      targetTitle = combinedRedirects.get(targetTitle);
    }
    const wt = combinedPages.get(targetTitle);
    if (!wt) {
      unmatched.push(entry.name);
    }

    const itemIdRaw = wt ? extractField(wt, 'itemid') : '';
    const itemId = itemIdRaw ? Math.round(parseNumber(itemIdRaw, 0)) : undefined;
    const armor = wt ? Math.max(0, Math.round(parseNumber(extractField(wt, 'armor'), 0))) : 0;
    const levelRequired = wt
      ? Math.max(0, Math.round(parseNumber(extractField(wt, 'levelrequired'), 0)))
      : 0;
    const imbueSlots = wt
      ? Math.max(0, Math.min(3, Math.round(parseNumber(extractField(wt, 'imbueslots'), 0))))
      : 0;
    const upgradeClass = wt
      ? Math.max(0, Math.min(4, Math.round(parseNumber(extractField(wt, 'upgradeclass'), 0))))
      : 0;
    const weightOz = wt ? Math.max(0, Number(parseNumber(extractField(wt, 'weight'), 0).toFixed(2))) : 0;
    const vocRaw = wt ? extractField(wt, 'vocrequired') : '';
    const resistRaw = wt ? extractField(wt, 'resist') : '';
    const attribRaw = wt ? extractField(wt, 'attrib') : '';
    const augmentsRaw = wt ? extractField(wt, 'augments') : '';

    const item = applyVariantOverrides(entry.name, {
      id: entry.slug,
      slug: entry.slug,
      name: entry.name,
      slot,
      spritePath: `/equipment/${jsonPrefix}/${entry.slug}.png`,
      ...(itemId ? { itemId } : {}),
      armor,
      levelRequired,
      vocations: parseVocations(vocRaw),
      imbueSlots,
      upgradeClass,
      weightOz,
      resist: parseResist(resistRaw),
      bonuses: parseAttrib(attribRaw),
      ...(augmentsRaw ? { augments: augmentsRaw } : {}),
      wikiMatched: Boolean(wt),
    });

    catalog.push(item);
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const outFile = path.join(DATA_DIR, `${jsonPrefix}.json`);
  fs.writeFileSync(outFile, JSON.stringify(catalog, null, 2), 'utf8');

  console.log(
    `Built ${catalog.length} items into ${outFile}. Matched: ${catalog.length - unmatched.length}/${catalog.length}`,
  );
  if (unmatched.length > 0) {
    console.log('Unmatched items:', unmatched.join(', '));
  }
}

const SLOT_MANIFEST_PREFIX = {
  helmet: 'helmets',
  helmets: 'helmets',
  armor: 'armors',
  armors: 'armors',
};

const args = process.argv.slice(2);
const slotIdx = args.indexOf('--slot');
const requested = slotIdx !== -1 ? args[slotIdx + 1] : 'helmet';
const normalizedSlot =
  requested === 'helmets'
    ? 'helmet'
    : requested === 'armors'
      ? 'armor'
      : requested;
const manifestPrefix = SLOT_MANIFEST_PREFIX[requested] || `${normalizedSlot}s`;

buildCatalog(normalizedSlot, manifestPrefix).catch((err) => {
  console.error(err);
  process.exit(1);
});
