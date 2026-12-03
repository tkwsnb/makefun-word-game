// Deterministic screenshot scene presets (?shot=cover|play|forge|end) for EMBERWORDS.

import { HEAT_LIFETIME_SEC } from './letters.js';
import { calculateWordScore, formatScoreBreakdown } from './score.js';

/** Apply a deterministic screenshot scene to a ForgeGame instance and freeze simulation. */
export function applyShotScene(game, shotName) {
  const mode = String(shotName || '').toLowerCase();
  if (!mode) return false;

  if (mode === 'cover' || mode === 'title' || mode === 'start') {
    game.screen = 'title';
    game.frozen = true;
    game.onChange();
    return true;
  }

  if (mode === 'play') {
    buildPlayScene(game);
    return true;
  }

  if (mode === 'forge') {
    buildForgeScene(game);
    return true;
  }

  if (mode === 'end' || mode === 'gameover') {
    buildEndScene(game);
    return true;
  }

  return false;
}

/** Mid-round active scene: 6 tiles with varied heat, glowing ember T, TORCH being forged, x3 chain. */
function buildPlayScene(game) {
  game.screen = 'playing';
  game.frozen = true;
  game.timeRemaining = 54;
  game.nextTileId = 1;
  game.forgedWords = [
    buildHistoryEntry('FLAME', 1),
    buildHistoryEntry('EARTH', 2),
    buildHistoryEntry('HEAT', 3),
  ];
  game.score = game.forgedWords.reduce((sum, item) => sum + item.points, 0);
  game.chain = 3;
  game.maxChain = 3;
  game.spawnTimer = 1.6;
  game.feedback = null;
  game.lastForgedBurst = 0;

  const tEmber = game.createTile('T', { heat: HEAT_LIFETIME_SEC * 0.80, isEmber: true, dropAnim: 0 });
  const oTile = game.createTile('O', { heat: HEAT_LIFETIME_SEC * 0.58, dropAnim: 0 });
  const rTile = game.createTile('R', { heat: HEAT_LIFETIME_SEC * 0.90, dropAnim: 0 });
  const cTile = game.createTile('C', { heat: HEAT_LIFETIME_SEC * 0.30, dropAnim: 0 });
  const hTile = game.createTile('H', { heat: HEAT_LIFETIME_SEC * 0.17, dropAnim: 0 });
  const kTile = game.createTile('K', { heat: HEAT_LIFETIME_SEC * 0.94, dropAnim: 0 });

  game.slots = [tEmber, oTile, rTile, cTile, hTile, kTile, null];
  game.selectedIds = [tEmber.id, oTile.id, rTile.id, cTile.id, hTile.id];
  game.onChange();
}

/** Forged success moment: TORCH forged for +220 pts, chain jumps x3 -> x4, H becomes the new ember. */
function buildForgeScene(game) {
  game.screen = 'playing';
  game.frozen = true;
  game.timeRemaining = 53;
  game.nextTileId = 1;
  game.forgedWords = [
    buildHistoryEntry('FLAME', 1),
    buildHistoryEntry('EARTH', 2),
    buildHistoryEntry('HEAT', 3),
    buildHistoryEntry('TORCH', 4),
  ];
  const latest = game.forgedWords[game.forgedWords.length - 1];
  game.score = game.forgedWords.reduce((sum, item) => sum + item.points, 0);
  game.chain = 4;
  game.maxChain = 4;
  game.spawnTimer = 2.4;
  game.selectedIds = [];
  game.lastForgedBurst = 1.4;

  const hEmber = game.createTile('H', { heat: HEAT_LIFETIME_SEC, isEmber: true, dropAnim: 0 });
  const eTile = game.createTile('E', { heat: HEAT_LIFETIME_SEC * 0.86, dropAnim: 0 });
  const aTile = game.createTile('A', { heat: HEAT_LIFETIME_SEC * 0.72, dropAnim: 0 });
  const kTile = game.createTile('K', { heat: HEAT_LIFETIME_SEC * 0.88, dropAnim: 0 });
  const vTile = game.createTile('V', { heat: HEAT_LIFETIME_SEC * 0.54, dropAnim: 0 });
  const yTile = game.createTile('Y', { heat: HEAT_LIFETIME_SEC * 0.32, dropAnim: 0 });

  game.slots = [eTile, aTile, hEmber, kTile, vTile, yTile, null];
  game.feedback = {
    kind: 'forged',
    title: 'FORGED!',
    word: latest.word,
    points: latest.points,
    detail: formatScoreBreakdown(calculateWordScore(latest.word, 4)),
    prevMult: 3,
    newMult: 4,
    chainUp: true,
    chain: 4,
    newEmber: 'H',
    timer: 2.3,
  };
  game.onChange();
}

/** Round complete summary screen with score, longest word, max chain, and full chain log. */
function buildEndScene(game) {
  game.screen = 'ended';
  game.frozen = true;
  game.timeRemaining = 0;
  game.nextTileId = 1;
  const words = ['FLAME', 'EARTH', 'HEARTH', 'HEAT', 'TORCH', 'HEAVY', 'YARD', 'DARK', 'KIND'];
  game.forgedWords = words.map((word, idx) => buildHistoryEntry(word, idx + 1));
  game.score = game.forgedWords.reduce((sum, item) => sum + item.points, 0);
  game.chain = words.length;
  game.maxChain = 5;
  game.slots = [null, null, null, null, null, null, null];
  game.selectedIds = [];
  game.feedback = null;
  game.onChange();
}

/** Helper to construct a scored word entry using the real scoring engine. */
function buildHistoryEntry(word, chainCount) {
  const res = calculateWordScore(word, chainCount);
  return {
    word: res.word,
    points: res.total,
    basePoints: res.basePoints,
    rareBonus: res.rareBonus,
    multiplier: res.multiplier,
    chain: chainCount,
  };
}
