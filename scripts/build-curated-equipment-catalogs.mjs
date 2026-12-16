#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data', 'equipment');

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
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
      /(physical|fire|ice|energy|earth|death|holy|lifedrain|life drain|manadrain|mana drain)\s*([+-]?\d+(?:\.\d+)?)\s*%?/i,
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
      'life drain': 'LifeDrain',
      manadrain: 'ManaDrain',
      'mana drain': 'ManaDrain',
    };
    const norm = keyMap[m[1].toLowerCase()];
    const val = Number.parseFloat(m[2]);
    if (norm && Number.isFinite(val) && val !== 0) {
      resist[norm] = val;
    }
  }
  return resist;
}

function parseAttrib(raw, wt) {
  const bonuses = {};
  if (raw) {
    const segments = raw.split(',').map((s) => s.trim());
    for (const seg of segments) {
      let m;
      if ((m = seg.match(/^magic level\s*([+-]\d+)/i))) {
        bonuses.magicLevel = (bonuses.magicLevel || 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/distance fighting\s*([+-]\d+)/i))) {
        bonuses.distanceSkill = (bonuses.distanceSkill || 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/sword fighting\s*([+-]\d+)/i))) {
        bonuses.swordSkill = (bonuses.swordSkill || 0) + Number.parseInt(m[1], 10);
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
      } else if ((m = seg.match(/^speed\s*([+-]\d+)/i))) {
        bonuses.speed = Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/critical hit chance\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.critChancePct = (bonuses.critChancePct || 0) + Number.parseFloat(m[1]);
      } else if ((m = seg.match(/critical extra damage\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.critExtraDmgPct = (bonuses.critExtraDmgPct || 0) + Number.parseFloat(m[1]);
      } else if ((m = seg.match(/mana leech(?:\s+amount)?\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.manaLeechPct = (bonuses.manaLeechPct || 0) + Number.parseFloat(m[1]);
      } else if ((m = seg.match(/life leech(?:\s+amount)?\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.lifeLeechPct = (bonuses.lifeLeechPct || 0) + Number.parseFloat(m[1]);
      } else if ((m = seg.match(/perfect shot\s*([+-]\d+)/i))) {
        bonuses.perfectShot = Number.parseInt(m[1], 10);
      }
    }
  }

  // Dedicated infobox combat fields (e.g. Sanguine/Grand Sanguine rods/wands/weapons)
  const critCh = parseNumber(extractField(wt, 'crithit_ch'), 0);
  const critDmg = parseNumber(extractField(wt, 'critextra_dmg'), 0);
  const manaLeech = parseNumber(extractField(wt, 'manaleech_am'), 0);
  const hpLeech = parseNumber(extractField(wt, 'hpleech_am'), 0);
  if (critCh > 0 && !bonuses.critChancePct) bonuses.critChancePct = critCh;
  if (critDmg > 0 && !bonuses.critExtraDmgPct) bonuses.critExtraDmgPct = critDmg;
  if (manaLeech > 0 && !bonuses.manaLeechPct) bonuses.manaLeechPct = manaLeech;
  if (hpLeech > 0 && !bonuses.lifeLeechPct) bonuses.lifeLeechPct = hpLeech;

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

function parseDurationSeconds(raw) {
  if (!raw) return 0;
  const m = raw.toLowerCase().match(/(\d+(?:\.\d+)?)\s*(hour|hours|hr|hrs|minute|minutes|min|second|seconds|sec)/);
  if (!m) return 0;
  const val = Number.parseFloat(m[1]);
  const unit = m[2];
  if (unit.startsWith('hour') || unit.startsWith('hr')) return Math.round(val * 3600);
  if (unit.startsWith('min')) return Math.round(val * 60);
  return Math.round(val);
}

function normalizeElementName(raw) {
  const lower = (raw || '').trim().toLowerCase();
  const map = {
    fire: 'Fire',
    ice: 'Ice',
    energy: 'Energy',
    earth: 'Earth',
    death: 'Death',
    holy: 'Holy',
  };
  return map[lower];
}

function extractElementalAttack(wt) {
  const fields = [
    ['fire_attack', 'Fire'],
    ['ice_attack', 'Ice'],
    ['energy_attack', 'Energy'],
    ['earth_attack', 'Earth'],
    ['death_attack', 'Death'],
    ['holy_attack', 'Holy'],
  ];
  for (const [field, elem] of fields) {
    const val = Math.round(parseNumber(extractField(wt, field), 0));
    if (val > 0) {
      return { attackElement: val, attackElementType: elem };
    }
  }
  return { attackElement: 0, attackElementType: undefined };
}

function detectWeaponCategory(wt, title) {
  const primary = extractField(wt, 'primarytype').toLowerCase();
  const secondary = extractField(wt, 'secondarytype').toLowerCase();
  const weaponType = extractField(wt, 'weapontype').toLowerCase();
  if (primary.includes('sword') || weaponType === 'sword') return 'sword';
  if (primary.includes('axe') || weaponType === 'axe') return 'axe';
  if (primary.includes('club') || weaponType === 'club') return 'club';
  if (primary.includes('fist') || weaponType.includes('fist')) return 'fist';
  if (secondary.includes('bow') && !secondary.includes('crossbow')) return 'bow';
  if (secondary.includes('crossbow')) return 'crossbow';
  if (secondary.includes('throwing') || /star$/i.test(title)) return 'throwing';
  if (primary.includes('rod')) return 'rod';
  if (primary.includes('wand')) return 'wand';
  if (/bow/i.test(title) && !/crossbow/i.test(title)) return 'bow';
  if (/crossbow/i.test(title)) return 'crossbow';
  return undefined;
}

function detectShieldCategory(wt) {
  const primary = extractField(wt, 'primarytype').toLowerCase();
  if (primary.includes('quiver')) return 'quiver';
  if (primary.includes('spellbook')) return 'spellbook';
  return 'shield';
}

const DEFAULT_CONSUMABLE_COSTS = {
  might_ring: 10000, // ~20 charges
  stone_skin_amulet: 12000, // 5 charges
  prismatic_ring: 45000, // 60 min
  prismatic_necklace: 30000, // 750 charges
  gill_necklace: 25000, // 750 charges
  necklace_of_the_deep: 15000, // 50 charges
  ring_of_red_plasma: 8000, // 30 min
  ring_of_blue_plasma: 8000, // 30 min
  ring_of_green_plasma: 8000, // 30 min
  ring_of_orange_plasma: 8000, // 30 min
  collar_of_red_plasma: 8000, // 30 min
  collar_of_blue_plasma: 8000, // 30 min
  collar_of_green_plasma: 8000, // 30 min
  collar_of_orange_plasma: 8000, // 30 min
  charged_spiritthorn_ring: 250000, // 5 Silver Tokens / 3h
  charged_alicorn_ring: 250000,
  charged_arboreal_ring: 250000,
  charged_arcanomancer_sigil: 250000,
  charged_ethereal_ring: 250000,
  enchanted_turtle_amulet: 100000, // 2 Silver Tokens / 2h
  enchanted_theurgic_amulet: 100000,
  enchanted_pendulet: 100000,
  enchanted_sleep_shawl: 100000,
  enchanted_merudri_brooch: 100000,
  enchanted_flamingo_amulet_of_valor: 150000, // 3h
  enchanted_flamingo_amulet_of_precision: 150000,
  enchanted_flamingo_amulet_of_destruction: 150000,
  enchanted_flamingo_amulet_of_nature: 150000,
  enchanted_swan_amulet_of_balance: 150000,
  enchanted_werewolf_amulet: 20000, // 2 Moonlight Crystals / 1h
  enchanted_blister_ring: 60000, // 1h
  energy_ring: 2000,
  time_ring: 2000,
  dwarven_ring: 2000,
  stealth_ring: 5000,
  life_ring: 900,
  ring_of_healing: 2000,
  elven_amulet: 500,
  garlic_necklace: 100,
  greater_garlic_necklace: 20000,
  dragon_necklace: 1000,
  magma_amulet: 1500,
  glacier_amulet: 1500,
  lightning_pendant: 1500,
  terra_amulet: 1500,
  sacred_tree_amulet: 3000,
  shockwave_amulet: 3000,
  bonfire_amulet: 3000,
  leviathans_amulet: 3000,
};

async function fetchCategoryMembers(cat) {
  const out = [];
  let cmcontinue = '';
  while (true) {
    const url =
      `https://tibia.fandom.com/api.php?action=query&list=categorymembers&cmtitle=Category:${cat}&cmlimit=500&format=json` +
      (cmcontinue ? `&cmcontinue=${encodeURIComponent(cmcontinue)}` : '');
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TibiaHuntLab/1.0 EquipmentCatalogBuilder' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${cat}`);
    const data = await res.json();
    for (const m of data.query?.categorymembers || []) {
      if (m.ns === 0 && m.title.replace(/_/g, ' ') !== cat.replace(/_/g, ' ')) {
        out.push(m.title);
      }
    }
    if (!data.continue?.cmcontinue) break;
    cmcontinue = data.continue.cmcontinue;
  }
  return out;
}

async function fetchPages(titles) {
  const pages = new Map();
  const unique = Array.from(new Set(titles));
  for (let i = 0; i < unique.length; i += 40) {
    const batch = unique.slice(i, i + 40);
    const url =
      'https://tibia.fandom.com/api.php?action=query&titles=' +
      encodeURIComponent(batch.join('|')) +
      '&prop=revisions&rvprop=content&rvslots=main&format=json&redirects=1';
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TibiaHuntLab/1.0 EquipmentCatalogBuilder' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching pages`);
    const data = await res.json();
    for (const p of Object.values(data.query?.pages || {})) {
      if (p.missing !== undefined) continue;
      const wt = p.revisions?.[0]?.slots?.main?.['*'] || '';
      if (wt && /Infobox[_ ]Object/i.test(wt)) {
        pages.set(p.title, wt);
      }
    }
  }
  return pages;
}

function isExcludedJunkTitle(title) {
  return /\((replica|used|weak|quest|silver|unequipped|broken)\)|^broken |chocolatey/i.test(
    title,
  );
}

function buildItem(title, slot, spriteDir, wt, extra = {}) {
  const slug = slugify(title);
  const itemIdRaw = extractField(wt, 'itemid');
  const itemId = itemIdRaw ? Math.round(parseNumber(itemIdRaw, 0)) : undefined;
  const armor = Math.max(0, Math.round(parseNumber(extractField(wt, 'armor'), 0)));
  const levelRequired = Math.max(0, Math.round(parseNumber(extractField(wt, 'levelrequired'), 0)));
  const imbueSlots = Math.max(0, Math.min(3, Math.round(parseNumber(extractField(wt, 'imbueslots'), 0))));
  const upgradeClass = Math.max(0, Math.min(4, Math.round(parseNumber(extractField(wt, 'upgradeclass'), 0))));
  const weightOz = Math.max(0, Number(parseNumber(extractField(wt, 'weight'), 0).toFixed(2)));
  const resist = parseResist(extractField(wt, 'resist'));
  const bonuses = parseAttrib(extractField(wt, 'attrib'), wt);
  const vocations = parseVocations(extractField(wt, 'vocrequired'));
  const augmentsRaw = extractField(wt, 'augments');

  const defense = Math.max(0, Math.round(parseNumber(extractField(wt, 'defense'), 0)));
  const defenseMod = Math.round(parseNumber(extractField(wt, 'defensemod'), 0));
  const range = Math.max(0, Math.round(parseNumber(extractField(wt, 'range'), 0)));
  const volume = Math.max(0, Math.round(parseNumber(extractField(wt, 'volume'), 0)));
  const attackPhysical = Math.max(0, Math.round(parseNumber(extractField(wt, 'attack'), 0)));
  const { attackElement, attackElementType } = extractElementalAttack(wt);
  const atkMod = Math.round(parseNumber(extractField(wt, 'atk_mod'), 0));
  const hitMod = Math.round(parseNumber(extractField(wt, 'hit_mod'), 0));
  const damageRange = extractField(wt, 'damagerange');
  const damageElement = normalizeElementName(extractField(wt, 'damagetype'));
  const handsField = extractField(wt, 'hands').toLowerCase();
  const hands =
    extra.hands ??
    (handsField === 'two' || extractField(wt, 'slot').toLowerCase().includes('both')
      ? 2
      : handsField === 'one'
        ? 1
        : undefined);

  const durationSeconds =
    extra.durationSeconds ?? parseDurationSeconds(extractField(wt, 'duration'));
  const charges =
    extra.charges ?? Math.max(0, Math.round(parseNumber(extractField(wt, 'charges'), 0)));
  const npcPrice = Math.max(0, Math.round(parseNumber(extractField(wt, 'npcprice'), 0)));
  const defaultCostGp =
    DEFAULT_CONSUMABLE_COSTS[slug] ?? (npcPrice > 0 && (durationSeconds > 0 || charges > 0) ? npcPrice : undefined);

  const item = {
    id: slug,
    slug,
    name: title,
    slot,
    spritePath: `/equipment/${spriteDir}/${slug}.png`,
    hasSprite: false,
    ...(extra.category ? { category: extra.category } : {}),
    ...(itemId ? { itemId } : {}),
    armor,
    levelRequired,
    vocations,
    imbueSlots,
    upgradeClass,
    weightOz,
    resist,
    bonuses,
    ...(augmentsRaw ? { augments: augmentsRaw } : {}),
    ...(hands ? { hands } : {}),
    ...(attackPhysical > 0 ? { attackPhysical } : {}),
    ...(attackElement > 0 ? { attackElement } : {}),
    ...(attackElementType ? { attackElementType } : {}),
    ...(atkMod !== 0 ? { atkMod } : {}),
    ...(hitMod !== 0 ? { hitMod } : {}),
    ...(damageRange ? { damageRange } : {}),
    ...(damageElement ? { damageElement } : {}),
    ...(defense > 0 ? { defense } : {}),
    ...(defenseMod !== 0 ? { defenseMod } : {}),
    ...(range > 0 ? { range } : {}),
    ...(volume > 0 ? { volume } : {}),
    ...(durationSeconds > 0 ? { durationSeconds } : {}),
    ...(charges > 0 ? { charges } : {}),
    ...(defaultCostGp ? { defaultCostGp } : {}),
    wikiMatched: true,
  };

  return item;
}

const UNCHARGED_TO_CHARGED = new Set([
  'Turtle Amulet',
  'Theurgic Amulet',
  'Pendulet',
  'Sleep Shawl',
  'Werewolf Amulet',
  'Merudri Brooch',
  'Swan Amulet of Balance',
  'Flamingo Amulet of Valor',
  'Flamingo Amulet of Precision',
  'Flamingo Amulet of Destruction',
  'Flamingo Amulet of Nature',
  'Spiritthorn Ring',
  'Alicorn Ring',
  'Arboreal Ring',
  'Arcanomancer Sigil',
  'Ethereal Ring',
  'Blister Ring',
  'Ring of Secret Thoughts',
]);

async function buildAll() {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  // 1. LEGS
  {
    const titles = (await fetchCategoryMembers('Legs')).filter((t) => !isExcludedJunkTitle(t));
    const pages = await fetchPages(titles);
    const items = [];
    for (const [t, wt] of pages) {
      const item = buildItem(t, 'legs', 'legs', wt);
      if (
        item.armor >= 4 ||
        Object.keys(item.resist).length > 0 ||
        Object.keys(item.bonuses).length > 0 ||
        item.upgradeClass >= 1
      ) {
        items.push(item);
      }
    }
    items.sort((a, b) => b.armor - a.armor || a.name.localeCompare(b.name));
    fs.writeFileSync(path.join(DATA_DIR, 'legs.json'), JSON.stringify(items, null, 2));
    console.log(`legs.json -> ${items.length} items`);
  }

  // 2. BOOTS
  {
    const excludedBoots = new Set([
      'Sandals',
      'Coconut Shoes',
      'Bunnyslippers',
      'Filthy Bunnyslippers',
      'Patched Boots',
      'Boots of Waterwalking',
      'Boots of Renewal',
      'Boots Products by NPC to sell to',
      'Yetislippers',
      'Traditional Leather Shoes',
      'Leather Boots',
      'Crocodile Boots',
    ]);
    const titles = (await fetchCategoryMembers('Boots')).filter(
      (t) => !isExcludedJunkTitle(t) && !excludedBoots.has(t),
    );
    const pages = await fetchPages(titles);
    const items = [];
    for (const [t, wt] of pages) {
      const extra =
        t === 'Pair of Soft Boots' ? { durationSeconds: 240 * 60 } : {};
      const item = buildItem(t, 'boots', 'boots', wt, extra);
      if (
        item.armor >= 1 ||
        Object.keys(item.resist).length > 0 ||
        Object.keys(item.bonuses).length > 0 ||
        t === 'Pair of Soft Boots'
      ) {
        items.push(item);
      }
    }
    items.sort((a, b) => b.armor - a.armor || a.name.localeCompare(b.name));
    fs.writeFileSync(path.join(DATA_DIR, 'boots.json'), JSON.stringify(items, null, 2));
    console.log(`boots.json -> ${items.length} items`);
  }

  // 3. SHIELDS (Shields + Spellbooks + Quivers)
  {
    const titles = Array.from(
      new Set([
        ...(await fetchCategoryMembers('Shields')),
        ...(await fetchCategoryMembers('Spellbooks')),
        ...(await fetchCategoryMembers('Quivers')),
      ]),
    ).filter((t) => !isExcludedJunkTitle(t));
    const pages = await fetchPages(titles);
    const excludedShields = new Set([
      'Eerie Song Book',
      'Mathmaster Shield',
      'Golden Blessed Shield',
      'Shield of Endless Search',
      'Strange Good Night Songs',
      'Silver Chimes',
      'Traditional Stein',
    ]);
    const items = [];
    for (const [t, wt] of pages) {
      if (excludedShields.has(t)) continue;
      const cat = detectShieldCategory(wt);
      const item = buildItem(t, 'shield', 'shields', wt, { category: cat });
      if (
        cat === 'quiver' ||
        cat === 'spellbook' ||
        (item.defense ?? 0) >= 28 ||
        Object.keys(item.resist).length > 0 ||
        Object.keys(item.bonuses).length > 0 ||
        item.imbueSlots >= 1
      ) {
        items.push(item);
      }
    }
    items.sort((a, b) => (b.defense ?? 0) - (a.defense ?? 0) || a.name.localeCompare(b.name));
    fs.writeFileSync(path.join(DATA_DIR, 'shields.json'), JSON.stringify(items, null, 2));
    console.log(`shields.json -> ${items.length} items`);
  }

  // 4. WEAPONS (Swords, Axes, Clubs, Fist, Bows, Crossbows, Throwing Stars, Rods, Wands)
  {
    const weaponCats = [
      'Sword_Weapons',
      'Axe_Weapons',
      'Club_Weapons',
      'Fist_Fighting_Weapons',
      'Bows',
      'Crossbows',
      'Rods',
      'Wands',
    ];
    const catTitles = (await Promise.all(weaponCats.map(fetchCategoryMembers))).flat();
    const titles = Array.from(
      new Set([...catTitles, 'Assassin Star', 'Royal Star']),
    ).filter((t) => !isExcludedJunkTitle(t));
    const pages = await fetchPages(titles);
    const items = [];
    for (const [t, wt] of pages) {
      const cat = detectWeaponCategory(wt, t);
      if (!cat) continue;
      const defaultHands =
        cat === 'bow' || cat === 'crossbow'
          ? 2
          : cat === 'rod' || cat === 'wand' || cat === 'throwing'
            ? 1
            : undefined;
      const item = buildItem(t, 'weapon', 'weapons', wt, {
        category: cat,
        hands: defaultHands,
      });
      const totalAtk = (item.attackPhysical ?? 0) + (item.attackElement ?? 0);
      const isCastWeapon = cat === 'rod' || cat === 'wand';
      const isRanged = cat === 'bow' || cat === 'crossbow' || cat === 'throwing';
      const isFist = cat === 'fist';

      const huntViable =
        item.levelRequired >= 40 ||
        item.imbueSlots >= 1 ||
        item.upgradeClass >= 2 ||
        totalAtk >= 38 ||
        (isCastWeapon && (item.levelRequired >= 19 || Object.keys(item.bonuses).length > 0)) ||
        (isRanged && (item.levelRequired >= 35 || (item.atkMod ?? 0) >= 2)) ||
        (isFist && (item.levelRequired >= 15 || totalAtk >= 20));

      if (!huntViable) continue;
      items.push(item);
    }
    items.sort(
      (a, b) =>
        (b.attackPhysical ?? 0) +
          (b.attackElement ?? 0) +
          (b.atkMod ?? 0) -
          ((a.attackPhysical ?? 0) + (a.attackElement ?? 0) + (a.atkMod ?? 0)) ||
        b.levelRequired - a.levelRequired ||
        a.name.localeCompare(b.name),
    );
    fs.writeFileSync(path.join(DATA_DIR, 'weapons.json'), JSON.stringify(items, null, 2));
    console.log(`weapons.json -> ${items.length} items`);
  }

  // 5. RINGS
  {
    const titles = (await fetchCategoryMembers('Rings')).filter(
      (t) => !isExcludedJunkTitle(t) && !UNCHARGED_TO_CHARGED.has(t),
    );
    const pages = await fetchPages(titles);
    const excludedRings = new Set([
      'Crystal Ring',
      'Gold Ring',
      'Engraved Wedding Ring',
      'Wedding Ring',
      'Family Signet Ring',
      "Brandon's Wedding Ring",
      "House Silversun's Signet Ring",
      'Suspicious Signet Ring',
      "Vampire's Signet Ring",
      'Ring of Temptation',
      'Ring of Ending',
      'Unstable Ring of Ending',
      'Ring of Wishes',
      'Horn (Ring)',
      'Ring of Souls (Depleted)',
      'Butterfly Ring',
      'Sweetheart Ring',
      'Frozen Claw',
      "Claw of 'The Noxious Spawn'",
    ]);
    const items = [];
    for (const [t, wt] of pages) {
      if (excludedRings.has(t)) continue;
      const item = buildItem(t, 'ring', 'rings', wt);
      if (
        item.armor > 0 ||
        Object.keys(item.resist).length > 0 ||
        Object.keys(item.bonuses).length > 0 ||
        (item.durationSeconds ?? 0) > 0 ||
        (item.charges ?? 0) > 0 ||
        item.levelRequired >= 50 ||
        t === 'Energy Ring' ||
        t === 'Time Ring' ||
        t === 'Dwarven Ring' ||
        t === 'Stealth Ring' ||
        t === 'Life Ring' ||
        t === 'Ring of Healing'
      ) {
        items.push(item);
      }
    }
    items.sort((a, b) => b.levelRequired - a.levelRequired || a.name.localeCompare(b.name));
    fs.writeFileSync(path.join(DATA_DIR, 'rings.json'), JSON.stringify(items, null, 2));
    console.log(`rings.json -> ${items.length} items`);
  }

  // 6. AMULETS
  {
    const titles = (await fetchCategoryMembers('Amulets_and_Necklaces')).filter(
      (t) => !isExcludedJunkTitle(t) && !UNCHARGED_TO_CHARGED.has(t),
    );
    const pages = await fetchPages(titles);
    const items = [];
    for (const [t, wt] of pages) {
      const item = buildItem(t, 'amulet', 'amulets', wt);
      if (
        item.armor > 0 ||
        Object.keys(item.resist).length > 0 ||
        Object.keys(item.bonuses).length > 0 ||
        (item.charges ?? 0) > 0 ||
        (item.durationSeconds ?? 0) > 0 ||
        t === 'Amulet of Loss' ||
        t === "Ferumbras' Amulet"
      ) {
        items.push(item);
      }
    }
    items.sort((a, b) => b.levelRequired - a.levelRequired || a.name.localeCompare(b.name));
    fs.writeFileSync(path.join(DATA_DIR, 'amulets.json'), JSON.stringify(items, null, 2));
    console.log(`amulets.json -> ${items.length} items`);
  }

  // 7. BACKPACKS
  {
    const extraContainers = ['Jewelled Backpack', 'Zaoan Chess Box'];
    const titles = Array.from(
      new Set([...(await fetchCategoryMembers('Backpacks')), ...extraContainers]),
    ).filter((t) => !isExcludedJunkTitle(t));
    const pages = await fetchPages(titles);
    const items = [];
    for (const [t, wt] of pages) {
      const item = buildItem(t, 'backpack', 'backpacks', wt);
      if ((item.volume ?? 0) > 0) {
        items.push(item);
      }
    }
    items.sort(
      (a, b) =>
        (b.volume ?? 0) - (a.volume ?? 0) ||
        a.weightOz - b.weightOz ||
        a.name.localeCompare(b.name),
    );
    fs.writeFileSync(path.join(DATA_DIR, 'backpacks.json'), JSON.stringify(items, null, 2));
    console.log(`backpacks.json -> ${items.length} items`);
  }

  // 8. AMMO & EXTRA SLOT TRINKETS
  {
    const curatedAmmoAndTrinkets = [
      // RP Arrows & Bolts
      'Diamond Arrow',
      'Spectral Bolt',
      'Prismatic Bolt',
      'Crystalline Arrow',
      'Infernal Bolt',
      'Drill Bolt',
      'Envenomed Arrow',
      'Onyx Arrow',
      'Sniper Arrow',
      'Flaming Arrow',
      'Flash Arrow',
      'Earth Arrow',
      'Shiver Arrow',
      'Burst Arrow',
      'Power Bolt',
      'Vortex Bolt',
      'Piercing Bolt',
      'Tarsal Arrow',
      'Arrow',
      'Bolt',
      // Extra Slot Trinkets & Light Sources
      'Sun Catcher',
      'Moon Mirror',
      'Starlight Vial',
      'Bone Fiddle',
      'Conch Shell Horn',
      'Frozen Starlight',
    ];
    const pages = await fetchPages(curatedAmmoAndTrinkets);
    const items = [];
    for (const title of curatedAmmoAndTrinkets) {
      const wt = pages.get(title);
      if (!wt) continue;
      const primary = extractField(wt, 'primarytype').toLowerCase();
      const cat = primary.includes('ammunition') ? 'ammo' : 'trinket';
      const item = buildItem(title, 'ammo', 'ammo', wt, { category: cat });
      if (cat === 'ammo') {
        item.vocations = ['rp'];
      }
      items.push(item);
    }
    fs.writeFileSync(path.join(DATA_DIR, 'ammo.json'), JSON.stringify(items, null, 2));
    console.log(`ammo.json -> ${items.length} items`);
  }
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
