// EMBERWORDS scoring rules: word length, rare letter bonuses, and ember chain multipliers.

import { getLetterBonus } from './letters.js';

export const POINTS_PER_LETTER = 10;
export const MAX_CHAIN_MULTIPLIER = 5;

/** Compute chain multiplier (1st word x1, 2nd x2, ..., capped at x5). */
export function getChainMultiplier(chainCount) {
  if (chainCount <= 1) return 1;
  return Math.min(chainCount, MAX_CHAIN_MULTIPLIER);
}

/** Sum rare-letter bonuses across every letter of a word. */
export function calculateRareBonus(word) {
  let bonus = 0;
  const upper = String(word || '').toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    bonus += getLetterBonus(upper[i]);
  }
  return bonus;
}

/**
 * Score a forged word at the given chain count:
 *   total = (length * 10 + rareBonus) * min(chainCount, 5)
 */
export function calculateWordScore(word, chainCount) {
  const upper = String(word || '').toUpperCase();
  const length = upper.length;
  const basePoints = length * POINTS_PER_LETTER;
  const rareBonus = calculateRareBonus(upper);
  const multiplier = getChainMultiplier(chainCount);
  const total = (basePoints + rareBonus) * multiplier;
  return {
    word: upper,
    length,
    basePoints,
    rareBonus,
    multiplier,
    total,
  };
}

/** Format a concise human-readable scoring formula for feedback banners. */
export function formatScoreBreakdown(scoreResult) {
  const { length, rareBonus, multiplier } = scoreResult;
  const rarePart = rareBonus > 0 ? ` +${rareBonus} RARE` : '';
  return `(${length}×${POINTS_PER_LETTER}${rarePart}) × ${multiplier}`;
}
