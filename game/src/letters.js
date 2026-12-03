// EMBERWORDS letter generation, vowel-balanced frequencies, rarity bonuses, and heat states.

export const TRAY_SIZE = 7;
export const SPAWN_INTERVAL_SEC = 4.0;
export const FAST_SPAWN_SEC = 0.85;
export const HEAT_LIFETIME_SEC = 20.0;

export const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);
export const RARE_HIGH_LETTERS = new Set(['J', 'Q', 'X', 'Z']);
export const RARE_MID_LETTERS = new Set(['K', 'F', 'H', 'V', 'W', 'Y']);

const VOWEL_WEIGHTS = [
  ['E', 14],
  ['A', 11],
  ['O', 9],
  ['I', 8],
  ['U', 5],
];

const CONSONANT_WEIGHTS = [
  ['T', 10],
  ['R', 9],
  ['S', 9],
  ['N', 8],
  ['L', 7],
  ['D', 6],
  ['C', 5],
  ['M', 5],
  ['P', 5],
  ['H', 5],
  ['B', 4],
  ['G', 4],
  ['F', 4],
  ['W', 3],
  ['Y', 3],
  ['K', 3],
  ['V', 2],
  ['X', 1],
  ['J', 1],
  ['Z', 1],
  ['Q', 1],
];

const ALL_WEIGHTS = [...VOWEL_WEIGHTS, ...CONSONANT_WEIGHTS];

/** Deterministic Mulberry32 PRNG returning values in [0, 1). */
export function createRng(seed = 1) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Return the rare-letter point bonus (+15 for J/Q/X/Z, +5 for K/F/H/V/W/Y, 0 otherwise). */
export function getLetterBonus(letter) {
  const ch = String(letter || '').toUpperCase();
  if (RARE_HIGH_LETTERS.has(ch)) return 15;
  if (RARE_MID_LETTERS.has(ch)) return 5;
  return 0;
}

/** Return the visual rarity tier for styling badges on tiles. */
export function getLetterRarity(letter) {
  const ch = String(letter || '').toUpperCase();
  if (RARE_HIGH_LETTERS.has(ch)) return 'epic';
  if (RARE_MID_LETTERS.has(ch)) return 'rare';
  return 'common';
}

/** Pick one weighted letter from a [letter, weight] table, avoiding over-duplicated letters. */
function pickFromTable(rng, table, counts) {
  const filtered = table.filter(([ch]) => (counts.get(ch) || 0) < 2);
  const pool = filtered.length > 0 ? filtered : table;
  let totalWeight = 0;
  for (const [, weight] of pool) totalWeight += weight;
  let roll = rng() * totalWeight;
  for (const [ch, weight] of pool) {
    roll -= weight;
    if (roll <= 0) return ch;
  }
  return pool[pool.length - 1][0];
}

/**
 * Pick the next falling letter for the tray.
 * Boosts vowel probability whenever vowels are scarce so players never stall.
 */
export function pickNextLetter(rng, trayLetters = []) {
  const counts = new Map();
  let vowelCount = 0;
  for (const ch of trayLetters) {
    const upper = ch.toUpperCase();
    counts.set(upper, (counts.get(upper) || 0) + 1);
    if (VOWELS.has(upper)) vowelCount += 1;
  }

  const total = trayLetters.length;
  const needVowel = vowelCount === 0 || (total >= 2 && vowelCount < 2 && rng() < 0.72);
  if (needVowel) {
    return pickFromTable(rng, VOWEL_WEIGHTS, counts);
  }
  if (total >= 3 && vowelCount / total > 0.55) {
    return pickFromTable(rng, CONSONANT_WEIGHTS, counts);
  }
  if (rng() < 0.42) {
    return pickFromTable(rng, VOWEL_WEIGHTS, counts);
  }
  return pickFromTable(rng, ALL_WEIGHTS, counts);
}

/** Generate a balanced opening tray (2 vowels + 3 consonants) so forging starts immediately. */
export function buildOpeningLetters(rng) {
  const counts = new Map();
  const letters = [];
  for (let i = 0; i < 2; i++) {
    const v = pickFromTable(rng, VOWEL_WEIGHTS, counts);
    letters.push(v);
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  for (let i = 0; i < 3; i++) {
    const c = pickFromTable(rng, CONSONANT_WEIGHTS, counts);
    letters.push(c);
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  // Shuffle deterministically
  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  return letters;
}

/** Classify remaining heat ratio [0..1] into a forge temperature stage. */
export function getHeatStage(heatRatio) {
  if (heatRatio > 0.65) return 'molten';
  if (heatRatio > 0.38) return 'hot';
  if (heatRatio > 0.18) return 'cooling';
  return 'cold';
}
