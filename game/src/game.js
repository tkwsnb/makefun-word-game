// EMBERWORDS core game engine: 90s timer, 7-slot heated tray, selection, forging, and ember chains.

import { isValidWord } from './words.js';
import {
  TRAY_SIZE,
  SPAWN_INTERVAL_SEC,
  FAST_SPAWN_SEC,
  HEAT_LIFETIME_SEC,
  createRng,
  getLetterBonus,
  getLetterRarity,
  pickNextLetter,
  buildOpeningLetters,
} from './letters.js';
import {
  getChainMultiplier,
  calculateWordScore,
  formatScoreBreakdown,
} from './score.js';

export const ROUND_DURATION_SEC = 90;

export class ForgeGame {
  constructor(options = {}) {
    this.audio = options.audio || null;
    this.roundDuration = options.roundDuration || ROUND_DURATION_SEC;
    this.seed = options.seed || 1;
    this.rng = createRng(this.seed);
    this.onChange = options.onChange || (() => {});

    this.screen = 'title';
    this.frozen = false;
    this.timeRemaining = this.roundDuration;
    this.score = 0;
    this.chain = 0;
    this.maxChain = 0;
    this.slots = new Array(TRAY_SIZE).fill(null);
    this.selectedIds = [];
    this.forgedWords = [];
    this.spawnTimer = SPAWN_INTERVAL_SEC;
    this.nextTileId = 1;
    this.feedback = null;
    this.lastForgedBurst = 0;
  }

  /** Create a new heated letter tile object. */
  createTile(letter, options = {}) {
    const ch = letter.toUpperCase();
    return {
      id: this.nextTileId++,
      letter: ch,
      heat: options.heat !== undefined ? options.heat : HEAT_LIFETIME_SEC,
      maxHeat: HEAT_LIFETIME_SEC,
      isEmber: Boolean(options.isEmber),
      bonus: getLetterBonus(ch),
      rarity: getLetterRarity(ch),
      dropAnim: options.dropAnim !== undefined ? options.dropAnim : 0.45,
      shakeAnim: 0,
    };
  }

  /** Reset and start a fresh 90-second forging round. */
  startRound(seed = null) {
    if (seed !== null) {
      this.seed = seed;
    } else if (this.screen === 'ended') {
      this.seed = (this.seed + 1) >>> 0 || 1;
    }
    this.rng = createRng(this.seed);
    this.screen = 'playing';
    this.frozen = false;
    this.timeRemaining = this.roundDuration;
    this.score = 0;
    this.chain = 0;
    this.maxChain = 0;
    this.slots = new Array(TRAY_SIZE).fill(null);
    this.selectedIds = [];
    this.forgedWords = [];
    this.spawnTimer = SPAWN_INTERVAL_SEC;
    this.nextTileId = 1;
    this.feedback = null;
    this.lastForgedBurst = 0;

    // Deal 5 balanced starting tiles so players can forge immediately.
    const opening = buildOpeningLetters(this.rng);
    for (let i = 0; i < opening.length; i++) {
      const heatOffset = i * 0.6;
      this.slots[i] = this.createTile(opening[i], {
        heat: HEAT_LIFETIME_SEC - heatOffset,
        dropAnim: 0.4 + i * 0.06,
      });
    }
    this.audio?.playDrop();
    this.onChange();
  }

  /** Return the active ember tile in the tray, or null if none exists. */
  getEmberTile() {
    for (const tile of this.slots) {
      if (tile && tile.isEmber) return tile;
    }
    return null;
  }

  /** Find a tile by ID across the 7 tray slots. */
  getTileById(tileId) {
    for (const tile of this.slots) {
      if (tile && tile.id === tileId) return tile;
    }
    return null;
  }

  /** Return all currently occupied tiles in slot order. */
  getActiveTiles() {
    return this.slots.filter((tile) => tile !== null);
  }

  /** Return the currently selected word string in uppercase. */
  getCurrentWord() {
    let word = '';
    for (const id of this.selectedIds) {
      const tile = this.getTileById(id);
      if (tile) word += tile.letter;
    }
    return word;
  }

  /** Return live preview validation & score for the selected letters. */
  getSelectionPreview() {
    const word = this.getCurrentWord();
    if (word.length === 0) return null;
    const valid = isValidWord(word);
    const nextChain = this.chain + 1;
    const scoreInfo = word.length >= 3 ? calculateWordScore(word, nextChain) : null;
    return { word, valid, scoreInfo };
  }

  /** Return the longest forged word of this round, or a dash if none. */
  getLongestWord() {
    let best = '';
    for (const entry of this.forgedWords) {
      if (entry.word.length > best.length) best = entry.word;
    }
    return best || '—';
  }

  /** Advance round timer, tile cooling, animations, and letter spawning. */
  tick(dt) {
    if (this.screen !== 'playing' || this.frozen) return;
    const step = Math.min(Math.max(dt, 0), 0.1);

    this.timeRemaining = Math.max(0, this.timeRemaining - step);
    if (this.timeRemaining <= 0) {
      this.endRound();
      return;
    }

    // Update feedback timer
    if (this.feedback) {
      this.feedback.timer -= step;
      if (this.feedback.timer <= 0) {
        this.feedback = null;
      }
    }
    if (this.lastForgedBurst > 0) {
      this.lastForgedBurst = Math.max(0, this.lastForgedBurst - step);
    }

    // Cool down every tile in the tray
    let emberCooled = false;
    let anyCooled = false;
    for (let i = 0; i < this.slots.length; i++) {
      const tile = this.slots[i];
      if (!tile) continue;
      if (tile.dropAnim > 0) tile.dropAnim = Math.max(0, tile.dropAnim - step);
      if (tile.shakeAnim > 0) tile.shakeAnim = Math.max(0, tile.shakeAnim - step);
      tile.heat -= step;
      if (tile.heat <= 0) {
        if (tile.isEmber) emberCooled = true;
        anyCooled = true;
        this.slots[i] = null;
        this.removeSelectedId(tile.id);
      }
    }

    if (emberCooled) {
      this.chain = 0;
      this.setFeedback({
        kind: 'cooled',
        title: 'EMBER COOLED!',
        detail: 'Chain multiplier reset — start your next word with any letter',
        timer: 2.2,
      });
    }
    if (anyCooled) {
      this.audio?.playCoolOut();
    }

    // Spawn new falling letters into open slots
    const activeCount = this.getActiveTiles().length;
    if (activeCount < TRAY_SIZE) {
      if (activeCount <= 1 && this.spawnTimer > FAST_SPAWN_SEC) {
        this.spawnTimer = FAST_SPAWN_SEC;
      }
      this.spawnTimer -= step;
      if (this.spawnTimer <= 0) {
        this.spawnNextTile();
        this.spawnTimer = SPAWN_INTERVAL_SEC;
      }
    } else {
      this.spawnTimer = SPAWN_INTERVAL_SEC;
    }

    this.onChange();
  }

  /** Drop one new weighted letter into a free tray slot. */
  spawnNextTile() {
    const emptyIndices = [];
    const currentLetters = [];
    for (let i = 0; i < this.slots.length; i++) {
      if (this.slots[i]) currentLetters.push(this.slots[i].letter);
      else emptyIndices.push(i);
    }
    if (emptyIndices.length === 0) return null;

    const slotIdx = emptyIndices[Math.floor(this.rng() * emptyIndices.length)];
    const letter = pickNextLetter(this.rng, currentLetters);
    const tile = this.createTile(letter, { heat: HEAT_LIFETIME_SEC, dropAnim: 0.45 });
    this.slots[slotIdx] = tile;
    this.audio?.playDrop();
    return tile;
  }

  /** Remove a tile ID from selection, clearing all if the required ember was removed. */
  removeSelectedId(tileId) {
    const idx = this.selectedIds.indexOf(tileId);
    if (idx === -1) return;
    const ember = this.getEmberTile();
    if (idx === 0 && ember && ember.id === tileId) {
      this.selectedIds = [];
    } else {
      this.selectedIds.splice(idx, 1);
    }
  }

  /** Click/toggle a tile in the tray by ID. */
  toggleTile(tileId) {
    if (this.screen !== 'playing' || this.frozen) return false;
    const tile = this.getTileById(tileId);
    if (!tile) return false;

    const existingIdx = this.selectedIds.indexOf(tileId);
    if (existingIdx !== -1) {
      this.removeSelectedId(tileId);
      this.audio?.playDeselect();
      this.onChange();
      return true;
    }

    // Enforce ember starting-letter rule
    const ember = this.getEmberTile();
    if (this.selectedIds.length === 0 && ember && tile.id !== ember.id) {
      tile.shakeAnim = 0.45;
      ember.shakeAnim = 0.45;
      this.setFeedback({
        kind: 'ember-warn',
        title: `MUST START WITH EMBER: ${ember.letter}`,
        detail: `Click the glowing ${ember.letter} tile first to keep your chain alive!`,
        timer: 1.8,
      });
      this.audio?.playInvalid();
      this.onChange();
      return false;
    }

    this.selectedIds.push(tileId);
    this.audio?.playSelect(this.selectedIds.length - 1);
    this.onChange();
    return true;
  }

  /** Select a matching unselected tile via keyboard letter press. */
  selectLetterByKey(letter) {
    if (this.screen !== 'playing' || this.frozen) return false;
    const target = String(letter || '').toUpperCase();
    if (!/^[A-Z]$/.test(target)) return false;

    const ember = this.getEmberTile();
    if (this.selectedIds.length === 0 && ember) {
      if (ember.letter === target) {
        return this.toggleTile(ember.id);
      }
      ember.shakeAnim = 0.45;
      this.setFeedback({
        kind: 'ember-warn',
        title: `MUST START WITH EMBER: ${ember.letter}`,
        detail: `Press ${ember.letter} or click the glowing ember tile first!`,
        timer: 1.8,
      });
      this.audio?.playInvalid();
      this.onChange();
      return false;
    }

    // Pick the coolest available matching tile so players naturally rescue dying tiles
    const candidates = this.getActiveTiles().filter(
      (t) => t.letter === target && !this.selectedIds.includes(t.id),
    );
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => a.heat - b.heat);
    return this.toggleTile(candidates[0].id);
  }

  /** Remove the last selected letter (Backspace). */
  backspace() {
    if (this.screen !== 'playing' || this.frozen) return;
    if (this.selectedIds.length === 0) return;
    this.selectedIds.pop();
    this.audio?.playDeselect();
    this.onChange();
  }

  /** Clear all selected letters (CLEAR button / Escape). */
  clearSelection() {
    if (this.screen !== 'playing' || this.frozen) return;
    if (this.selectedIds.length === 0) return;
    this.selectedIds = [];
    this.audio?.playDeselect();
    this.onChange();
  }

  /** Attempt to forge the currently selected word. */
  forgeWord() {
    if (this.screen !== 'playing' || this.frozen) return false;
    const word = this.getCurrentWord();
    if (word.length === 0) return false;

    if (word.length < 3 || !isValidWord(word)) {
      this.selectedIds = [];
      this.setFeedback({
        kind: 'error',
        title: 'NOT A WORD',
        detail: word.length < 3
          ? `"${word}" is too short — forge words of 3+ letters (no penalty)`
          : `"${word}" is not in the forge dictionary — selection cleared (no penalty)`,
        timer: 1.7,
      });
      this.audio?.playInvalid();
      this.onChange();
      return false;
    }

    const prevMult = getChainMultiplier(Math.max(this.chain, 1));
    const hadChain = this.chain > 0;
    this.chain += 1;
    if (this.chain > this.maxChain) this.maxChain = this.chain;

    const result = calculateWordScore(word, this.chain);
    this.score += result.total;
    this.forgedWords.push({
      word: result.word,
      points: result.total,
      basePoints: result.basePoints,
      rareBonus: result.rareBonus,
      multiplier: result.multiplier,
      chain: this.chain,
    });

    // Keep the LAST letter as the newly heated EMBER; consume all earlier letters in the word.
    const lastTileId = this.selectedIds[this.selectedIds.length - 1];
    const consumedIds = new Set(this.selectedIds.slice(0, -1));
    let newEmberLetter = '';

    for (let i = 0; i < this.slots.length; i++) {
      const tile = this.slots[i];
      if (!tile) continue;
      if (consumedIds.has(tile.id)) {
        this.slots[i] = null;
      } else if (tile.id === lastTileId) {
        tile.isEmber = true;
        tile.heat = HEAT_LIFETIME_SEC;
        tile.dropAnim = 0.35;
        newEmberLetter = tile.letter;
      } else {
        tile.isEmber = false;
      }
    }

    this.selectedIds = [];
    this.lastForgedBurst = 1.6;
    this.setFeedback({
      kind: 'forged',
      title: 'FORGED!',
      word: result.word,
      points: result.total,
      detail: formatScoreBreakdown(result),
      prevMult: hadChain ? prevMult : 1,
      newMult: result.multiplier,
      chainUp: hadChain && result.multiplier > prevMult,
      chain: this.chain,
      newEmber: newEmberLetter,
      timer: 2.3,
    });

    if (this.getActiveTiles().length <= 1) {
      this.spawnTimer = Math.min(this.spawnTimer, FAST_SPAWN_SEC);
    }

    this.audio?.playForge(this.chain);
    this.onChange();
    return true;
  }

  /** End the round and switch to the summary screen. */
  endRound() {
    this.screen = 'ended';
    this.timeRemaining = 0;
    this.selectedIds = [];
    this.audio?.playRoundEnd();
    this.onChange();
  }

  /** Set the active feedback banner payload. */
  setFeedback(payload) {
    this.feedback = payload;
  }

  /** Export a plain JSON-serializable state snapshot for verification and playtesting. */
  getStateSnapshot() {
    const ember = this.getEmberTile();
    return {
      screen: this.screen,
      timeRemaining: Number(this.timeRemaining.toFixed(2)),
      score: this.score,
      chain: this.chain,
      multiplier: getChainMultiplier(Math.max(this.chain, 1)),
      maxChain: this.maxChain,
      wordCount: this.forgedWords.length,
      longestWord: this.getLongestWord(),
      currentWord: this.getCurrentWord(),
      emberLetter: ember ? ember.letter : null,
      emberTileId: ember ? ember.id : null,
      feedbackKind: this.feedback ? this.feedback.kind : null,
      feedbackTitle: this.feedback ? this.feedback.title : null,
      tiles: this.slots.map((t, index) => (t ? {
        slot: index,
        id: t.id,
        letter: t.letter,
        heat: Number(t.heat.toFixed(2)),
        isEmber: t.isEmber,
        bonus: t.bonus,
        selected: this.selectedIds.includes(t.id),
      } : null)),
      forgedWords: this.forgedWords.map((w) => w.word),
    };
  }
}
