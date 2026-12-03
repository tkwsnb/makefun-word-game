// EMBERWORDS entry point: DOM rendering, input wiring, animation loop, and ?shot= bootstrap.

import { ForgeAudio } from './audio.js';
import { ForgeGame, ROUND_DURATION_SEC } from './game.js';
import { SPAWN_INTERVAL_SEC, getHeatStage } from './letters.js';
import { getChainMultiplier } from './score.js';
import { applyShotScene } from './shots.js';

const params = new URLSearchParams(window.location.search);
const initialSeed = Number(params.get('seed')) || 1;
const shotName = params.get('shot') || '';
const rawDuration = Number(params.get('duration'));
const roundDuration =
  Number.isFinite(rawDuration) && rawDuration >= 3 && rawDuration <= ROUND_DURATION_SEC
    ? rawDuration
    : ROUND_DURATION_SEC;

const audio = new ForgeAudio();

// Cache DOM nodes once at startup
const dom = {
  screenTitle: document.getElementById('screen-title'),
  screenPlay: document.getElementById('screen-play'),
  screenEnd: document.getElementById('screen-end'),
  btnStart: document.getElementById('btn-start'),
  btnRestart: document.getElementById('btn-restart'),
  btnForge: document.getElementById('btn-forge'),
  btnClear: document.getElementById('btn-clear'),
  btnMute: document.getElementById('btn-mute'),
  hudScore: document.getElementById('hud-score'),
  hudChain: document.getElementById('hud-chain'),
  hudChainCard: document.getElementById('hud-chain-card'),
  hudWords: document.getElementById('hud-words'),
  hudTimer: document.getElementById('hud-timer'),
  hudTimerCard: document.getElementById('hud-timer-card'),
  chainTrail: document.getElementById('chain-trail'),
  anvilStage: document.getElementById('anvil-stage'),
  sparkBurst: document.getElementById('spark-burst'),
  feedbackBanner: document.getElementById('feedback-banner'),
  feedbackTitle: document.getElementById('feedback-title'),
  feedbackWord: document.getElementById('feedback-word'),
  feedbackPoints: document.getElementById('feedback-points'),
  feedbackDetail: document.getElementById('feedback-detail'),
  feedbackChainBadge: document.getElementById('feedback-chain-badge'),
  feedbackEmberBadge: document.getElementById('feedback-ember-badge'),
  wordBuilder: document.getElementById('word-builder'),
  wordLetters: document.getElementById('word-letters'),
  wordMeta: document.getElementById('word-meta'),
  trayCount: document.getElementById('tray-count'),
  nextDropFill: document.getElementById('next-drop-fill'),
  traySlots: document.getElementById('tray-slots'),
  emberBanner: document.getElementById('ember-banner'),
  emberBannerText: document.getElementById('ember-banner-text'),
  emberBannerLetter: document.getElementById('ember-banner-letter'),
  emberBannerSub: document.getElementById('ember-banner-sub'),
  endScore: document.getElementById('end-score'),
  endWordsCount: document.getElementById('end-words-count'),
  endLongest: document.getElementById('end-longest'),
  endMaxChain: document.getElementById('end-max-chain'),
  endWordList: document.getElementById('end-word-list'),
};

let needsRender = true;
const game = new ForgeGame({
  audio,
  seed: initialSeed,
  roundDuration,
  onChange: () => {
    needsRender = true;
  },
});

/** Render the entire active screen from ForgeGame state. */
function render() {
  needsRender = false;
  dom.screenTitle.classList.toggle('hidden', game.screen !== 'title');
  dom.screenPlay.classList.toggle('hidden', game.screen !== 'playing');
  dom.screenEnd.classList.toggle('hidden', game.screen !== 'ended');

  if (game.screen === 'playing') {
    renderHud();
    renderAnvil();
    renderTray();
    renderDock();
  } else if (game.screen === 'ended') {
    renderEndScreen();
  }
}

/** Update top HUD bar: score, chain multiplier, word count, timer, and recent chain trail. */
function renderHud() {
  const mult = getChainMultiplier(Math.max(game.chain, 1));
  const secs = Math.ceil(game.timeRemaining);
  dom.hudScore.textContent = game.score.toLocaleString('en-US');
  dom.hudChain.textContent = `×${mult}`;
  dom.hudChainCard.classList.toggle('chain-hot', mult >= 2);
  dom.hudWords.textContent = String(game.forgedWords.length);
  dom.hudTimer.textContent = `${secs}s`;
  dom.hudTimerCard.classList.toggle('timer-urgent', secs <= 15);
  dom.btnMute.textContent = audio.muted ? 'MUTED (M)' : 'SOUND ON';

  // Render last 4 forged words in the HUD trail
  const recent = game.forgedWords.slice(-4);
  const trailHtml = recent
    .map((item, idx) => {
      const arrow = idx > 0 ? '<span class="trail-arrow">→</span>' : '';
      return `${arrow}<span class="trail-pill">${item.word}</span>`;
    })
    .join('');
  if (dom.chainTrail.innerHTML !== trailHtml) {
    dom.chainTrail.innerHTML = trailHtml;
  }
}

/** Render the anvil word builder or active FORGED!/error feedback banner. */
function renderAnvil() {
  const fb = game.feedback;
  const showFeedback = Boolean(fb && (game.selectedIds.length === 0 || fb.kind === 'ember-warn'));

  dom.anvilStage.classList.toggle('stage-forged', showFeedback && fb.kind === 'forged');
  dom.anvilStage.classList.toggle('stage-error', showFeedback && fb.kind === 'error');
  dom.sparkBurst.classList.toggle('hidden', !(showFeedback && fb.kind === 'forged'));

  if (showFeedback) {
    dom.wordBuilder.classList.add('hidden');
    dom.feedbackBanner.classList.remove('hidden');
    dom.feedbackBanner.className = `feedback-banner kind-${fb.kind}`;
    dom.feedbackTitle.textContent = fb.title;
    dom.feedbackWord.textContent = fb.word || '';
    dom.feedbackWord.classList.toggle('hidden', !fb.word);
    dom.feedbackPoints.textContent = fb.points ? `+${fb.points} PTS` : '';
    dom.feedbackPoints.classList.toggle('hidden', !fb.points);
    dom.feedbackDetail.textContent = fb.detail || '';

    if (fb.kind === 'forged') {
      dom.feedbackChainBadge.classList.remove('hidden');
      dom.feedbackChainBadge.textContent = fb.chainUp
        ? `CHAIN UP! ×${fb.prevMult} → ×${fb.newMult}`
        : `CHAIN ×${fb.newMult}`;
      dom.feedbackEmberBadge.classList.remove('hidden');
      dom.feedbackEmberBadge.textContent = `NEW EMBER: ${fb.newEmber}`;
    } else {
      dom.feedbackChainBadge.classList.add('hidden');
      dom.feedbackEmberBadge.classList.add('hidden');
    }
    return;
  }

  dom.feedbackBanner.classList.add('hidden');
  dom.wordBuilder.classList.remove('hidden');

  const preview = game.getSelectionPreview();
  const ember = game.getEmberTile();
  if (!preview) {
    dom.wordLetters.innerHTML = `<span class="word-placeholder">${
      ember
        ? `CLICK EMBER "${ember.letter}" TO START YOUR NEXT WORD`
        : 'CLICK HOT LETTERS OR TYPE A–Z TO FORGE A WORD'
    }</span>`;
    dom.wordMeta.innerHTML = `<span class="meta-neutral">3–7 letters • Rare bonuses: J/Q/X/Z +15, K/F/H/V/W/Y +5</span>`;
    return;
  }

  const tilesHtml = game.selectedIds
    .map((id, idx) => {
      const tile = game.getTileById(id);
      if (!tile) return '';
      const classes = ['anvil-letter'];
      if (tile.isEmber && idx === 0) classes.push('is-ember-letter');
      if (preview.valid) classes.push('is-valid-word');
      return `<span class="${classes.join(' ')}">${tile.letter}</span>`;
    })
    .join('');
  dom.wordLetters.innerHTML = tilesHtml;

  if (preview.valid && preview.scoreInfo) {
    const info = preview.scoreInfo;
    const rarePart = info.rareBonus > 0 ? ` +${info.rareBonus} RARE` : '';
    dom.wordMeta.innerHTML = `<span class="meta-valid">✓ READY TO FORGE • +${info.total} PTS (${info.length}×10${rarePart} ×${info.multiplier})</span>`;
  } else if (preview.word.length < 3) {
    dom.wordMeta.innerHTML = `<span class="meta-neutral">Add ${3 - preview.word.length} more letter${3 - preview.word.length > 1 ? 's' : ''} (3+ required)</span>`;
  } else {
    dom.wordMeta.innerHTML = `<span class="meta-neutral">Press ENTER or click FORGE to test "${preview.word}"</span>`;
  }
}

/** Render the 7-slot forging tray with heat bars, rarity pills, and ember indicators. */
function renderTray() {
  const activeCount = game.getActiveTiles().length;
  dom.trayCount.textContent = `FORGING TRAY — ${activeCount} / ${game.slots.length} TILES`;

  const dropProgress = activeCount >= game.slots.length
    ? 100
    : Math.max(0, Math.min(100, ((SPAWN_INTERVAL_SEC - game.spawnTimer) / SPAWN_INTERVAL_SEC) * 100));
  dom.nextDropFill.style.width = `${dropProgress.toFixed(1)}%`;

  const ember = game.getEmberTile();
  const mustPickEmberFirst = Boolean(ember && game.selectedIds.length === 0);

  // Build slot elements if needed, then update cleanly
  if (dom.traySlots.children.length !== game.slots.length) {
    dom.traySlots.innerHTML = '';
    for (let i = 0; i < game.slots.length; i++) {
      const slotEl = document.createElement('div');
      slotEl.className = 'tray-slot slot-empty';
      slotEl.dataset.slot = String(i);
      dom.traySlots.appendChild(slotEl);
    }
  }

  for (let i = 0; i < game.slots.length; i++) {
    const slotEl = dom.traySlots.children[i];
    const tile = game.slots[i];

    if (!tile) {
      if (!slotEl.classList.contains('slot-empty') || slotEl.textContent !== 'OPEN SLOT') {
        slotEl.className = 'tray-slot slot-empty';
        slotEl.innerHTML = '<span>OPEN SLOT</span>';
      }
      continue;
    }

    const ratio = Math.max(0, Math.min(1, tile.heat / tile.maxHeat));
    const stage = getHeatStage(ratio);
    const selIdx = game.selectedIds.indexOf(tile.id);
    const selected = selIdx !== -1;
    const secsLeft = Math.max(1, Math.ceil(tile.heat));

    slotEl.className = 'tray-slot';
    let btn = slotEl.firstElementChild;
    if (!btn || btn.tagName !== 'BUTTON' || Number(btn.dataset.tileId) !== tile.id) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.tileId = String(tile.id);
      btn.dataset.letter = tile.letter;
      btn.innerHTML = `
        <div class="tile-top-row">
          <span class="tile-left-group">
            <span class="tile-order-badge"></span>
            <span class="tile-ember-badge"></span>
          </span>
          <span class="tile-right-badge"></span>
        </div>
        <span class="tile-char">${tile.letter}</span>
        <div class="tile-heat-wrap">
          <div class="tile-heat-meta">
            <span class="heat-label">HEAT</span>
            <span class="heat-secs"></span>
          </div>
          <div class="tile-heat-track"><div class="tile-heat-fill"></div></div>
        </div>
      `;
      slotEl.innerHTML = '';
      slotEl.appendChild(btn);
    }

    const classes = ['letter-tile', `heat-${stage}`];
    if (tile.isEmber) classes.push('is-ember');
    if (selected) classes.push('is-selected');
    if (mustPickEmberFirst && !tile.isEmber) classes.push('needs-ember-first');
    if (tile.dropAnim > 0) classes.push('is-dropping');
    if (tile.shakeAnim > 0) classes.push('is-shaking');
    btn.className = classes.join(' ');
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');

    const orderBadge = btn.querySelector('.tile-order-badge');
    if (selected) {
      orderBadge.className = 'tile-order-badge tile-badge-order';
      orderBadge.textContent = String(selIdx + 1);
    } else {
      orderBadge.className = 'tile-order-badge hidden';
      orderBadge.textContent = '';
    }

    const emberBadge = btn.querySelector('.tile-ember-badge');
    if (tile.isEmber) {
      emberBadge.className = 'tile-ember-badge tile-badge-ember';
      emberBadge.textContent = 'EMBER';
    } else {
      emberBadge.className = 'tile-ember-badge hidden';
      emberBadge.textContent = '';
    }

    const rightBadge = btn.querySelector('.tile-right-badge');
    if (tile.bonus > 0) {
      rightBadge.className = `tile-right-badge tile-badge-rare ${tile.rarity}`;
      rightBadge.textContent = `+${tile.bonus}`;
    } else {
      rightBadge.className = 'tile-right-badge';
      rightBadge.textContent = '';
    }

    btn.querySelector('.heat-label').textContent = tile.isEmber ? 'EMBER' : stage.toUpperCase();
    btn.querySelector('.heat-secs').textContent = `${secsLeft}s`;
    btn.querySelector('.tile-heat-fill').style.width = `${(ratio * 100).toFixed(1)}%`;
  }
}

/** Render bottom dock: ember starting constraint and FORGE / CLEAR buttons. */
function renderDock() {
  const ember = game.getEmberTile();
  const preview = game.getSelectionPreview();

  dom.emberBanner.classList.toggle('has-ember', Boolean(ember));
  if (ember) {
    dom.emberBannerText.textContent = 'NEXT WORD MUST START WITH:';
    dom.emberBannerLetter.textContent = ember.letter;
    dom.emberBannerLetter.classList.remove('hidden');
    dom.emberBannerSub.textContent = `Keep chaining to climb up to ×5 multiplier!`;
  } else {
    dom.emberBannerText.textContent = 'START WITH ANY LETTER';
    dom.emberBannerLetter.classList.add('hidden');
    dom.emberBannerSub.textContent = 'Last letter of your forged word remains as the EMBER';
  }

  dom.btnClear.disabled = game.selectedIds.length === 0;
  dom.btnForge.disabled = game.selectedIds.length === 0;
  dom.btnForge.classList.toggle('forge-ready', Boolean(preview && preview.valid));
}

/** Render the TIME'S UP round summary screen. */
function renderEndScreen() {
  dom.endScore.textContent = game.score.toLocaleString('en-US');
  dom.endWordsCount.textContent = String(game.forgedWords.length);
  dom.endLongest.textContent = game.getLongestWord();
  dom.endMaxChain.textContent = `×${getChainMultiplier(Math.max(game.maxChain, 1))}`;

  if (game.forgedWords.length === 0) {
    dom.endWordList.innerHTML = '<p class="end-empty-note">No words forged this round — strike faster next time!</p>';
    return;
  }

  dom.endWordList.innerHTML = game.forgedWords
    .map((entry, idx) => {
      const letters = entry.word.split('');
      const prevWord = idx > 0 ? game.forgedWords[idx - 1].word : null;
      const chainedFromPrev = Boolean(prevWord && prevWord[prevWord.length - 1] === entry.word[0]);
      const styledWord = letters
        .map((ch, pos) => {
          const isStartEmber = chainedFromPrev && pos === 0;
          const isEndEmber = pos === letters.length - 1;
          if (isStartEmber || isEndEmber) {
            return `<span class="ember-char">${ch}</span>`;
          }
          return ch;
        })
        .join('');
      const connector = chainedFromPrev ? '<span class="end-chain-arrow">›</span>' : '';
      return `
        ${connector}
        <div class="end-word-chip">
          <span class="end-word-text">${styledWord}</span>
          <span class="end-word-mult">×${entry.multiplier}</span>
          <span class="end-word-pts">+${entry.points}</span>
        </div>
      `;
    })
    .join('');
}

// ==================== EVENT WIRING ====================

dom.btnStart.addEventListener('click', () => {
  audio.ensureContext();
  game.startRound(initialSeed);
});

dom.btnRestart.addEventListener('click', () => {
  audio.ensureContext();
  game.startRound();
});

dom.btnForge.addEventListener('click', () => {
  audio.ensureContext();
  game.forgeWord();
});

dom.btnClear.addEventListener('click', () => {
  audio.ensureContext();
  game.clearSelection();
});

dom.btnMute.addEventListener('click', () => {
  audio.toggleMute();
  needsRender = true;
});

dom.traySlots.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-tile-id]');
  if (!btn) return;
  audio.ensureContext();
  game.toggleTile(Number(btn.dataset.tileId));
});

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key;

  if (key === 'm' || key === 'M') {
    if (game.screen !== 'playing') {
      audio.toggleMute();
      needsRender = true;
      return;
    }
  }

  if (game.screen === 'title') {
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      audio.ensureContext();
      game.startRound(initialSeed);
    }
    return;
  }

  if (game.screen === 'ended') {
    if (key === 'r' || key === 'R' || key === 'Enter' || key === ' ') {
      event.preventDefault();
      audio.ensureContext();
      game.startRound();
    }
    return;
  }

  if (game.screen === 'playing') {
    if (key === 'Enter') {
      event.preventDefault();
      audio.ensureContext();
      game.forgeWord();
    } else if (key === 'Escape') {
      event.preventDefault();
      game.clearSelection();
    } else if (key === 'Backspace') {
      event.preventDefault();
      game.backspace();
    } else if (/^[a-zA-Z]$/.test(key)) {
      event.preventDefault();
      audio.ensureContext();
      const upper = key.toUpperCase();
      if (upper === 'M') {
        const hasSelectableM = game
          .getActiveTiles()
          .some((t) => t.letter === 'M' && !game.selectedIds.includes(t.id));
        if (!hasSelectableM) {
          audio.toggleMute();
          needsRender = true;
          return;
        }
      }
      game.selectLetterByKey(key);
    }
  }
});

// ==================== BOOTSTRAP & LOOP ====================

if (shotName) {
  applyShotScene(game, shotName);
  render();
} else {
  render();
}

// Expose read-only inspection & test hook for automated playtesting
window.__game = {
  state: () => game.getStateSnapshot(),
  applyShot: (name) => {
    applyShotScene(game, name);
    render();
  },
};

let lastTimestamp = performance.now();
function frameLoop(now) {
  const dt = (now - lastTimestamp) / 1000;
  lastTimestamp = now;
  if (!game.frozen && game.screen === 'playing') {
    game.tick(dt);
  }
  if (needsRender) {
    render();
  }
  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);
