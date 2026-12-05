import { COLS, ROWS, MODES, SHAPES, PIECE_COLORS, TetrisGame } from './tetris.js';
import { SoundManager } from './audio.js';
import { ParticleSystem } from './particles.js';

const CELL = 28;
const BOARD_W = COLS * CELL;
const BOARD_H = ROWS * CELL;
const SCORE_API_URL =
  'https://script.google.com/macros/s/AKfycby3np1gcVri2nxmdckhAI81VA0XV2dd0X-nV0KYiD1ft1PNSwBtf1xAXlOEcQXb0VUOuA/exec';

const containerEl = document.getElementById('pixi-container');
const scoreEl = document.getElementById('score-val');
const levelEl = document.getElementById('level-val');
const linesEl = document.getElementById('lines-val');
const holdCanvas = document.getElementById('hold-canvas');
const nextCanvas = document.getElementById('next-canvas');
const feverWrapEl = document.getElementById('fever-wrap');
const feverFillEl = document.getElementById('fever-fill');
const feverLabelEl = document.getElementById('fever-label');
const overlayEl = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySub = document.getElementById('overlay-sub');
const bestRecordEl = document.getElementById('best-record');
const modeBannerEl = document.getElementById('mode-banner');
const modeSelectorEl = document.getElementById('mode-selector');
const playerNameInput = document.getElementById('player-name');
const startBtn = document.getElementById('btn-start');
const openLbBtn = document.getElementById('btn-open-lb');
const lbBtn = document.getElementById('btn-lb');
const lbModalEl = document.getElementById('lb-modal');
const lbListEl = document.getElementById('lb-list');
const closeLbBtn = document.getElementById('btn-close-lb');
const tagModalEl = document.getElementById('tag-modal');
const welcomeTagInput = document.getElementById('welcome-tag-input');
const welcomeTagNotice = document.getElementById('welcome-tag-notice');
const tagNoticeEl = document.getElementById('tag-notice');
const saveTagBtn = document.getElementById('btn-save-tag');
const muteBtn = document.getElementById('btn-mute');
const pauseBtn = document.getElementById('btn-pause');

const sound = new SoundManager();
let selectedMode = 'endless';
const game = new TetrisGame(selectedMode);

let app;
let sheet;
let particles;
let boardLayer;
let gridLayer;
let dangerBorder;
let ghostSprites = [];
let activeSprites = [];
let coinOverlays = [];
let clockOverlays = [];
let specialOverlays = [];
let lockedSprites = Array.from({ length: ROWS }, () => Array(COLS).fill(null));

let isPlaying = false;
let isPaused = false;
let dropTimer = 0;
let chaosTimer = 0;
let chaosNextIsGarbage = true;
let shakeTime = 0;
let shakeMagnitude = 0;

function vibrate(pattern) {
  if (!sound.muted && typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {}
  }
}

function formatTime(sec) {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

function getBestKey(mode) {
  return `neon_tetris_best_${mode}`;
}

function loadBest(mode) {
  try {
    const raw = localStorage.getItem(getBestKey(mode));
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

function saveBestIfBetter(mode, val, lowerIsBetter = false) {
  const prev = loadBest(mode);
  const isBetter = prev === null || (lowerIsBetter ? val < prev : val > prev);
  if (isBetter) {
    try {
      localStorage.setItem(getBestKey(mode), String(val));
    } catch {}
  }
  return isBetter;
}

function getPlayerTag() {
  const val = (playerNameInput.value || '').trim().toUpperCase().slice(0, 10);
  return val || 'PLAYER';
}

function loadPlayerTag() {
  try {
    const saved = (localStorage.getItem('neon_tetris_tag') || '').trim();
    if (saved) {
      playerNameInput.value = saved;
      return true;
    }
  } catch {}
  return false;
}

function saveWelcomeTag() {
  const tag = (welcomeTagInput.value || '').trim().toUpperCase().slice(0, 10);
  if (!tag) {
    welcomeTagInput.focus();
    return;
  }
  playerNameInput.value = tag;
  try {
    localStorage.setItem('neon_tetris_tag', tag);
  } catch {}
  tagModalEl.classList.add('hidden');
}

let remoteScores = { endless: [], sprint: [], blitz: [], chaos: [] };

function loadLeaderboard(mode) {
  if (remoteScores[mode] && remoteScores[mode].length > 0) {
    return remoteScores[mode];
  }
  try {
    const raw = localStorage.getItem(`neon_tetris_lb_${mode}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function syncRemoteLeaderboard() {
  try {
    const res = await fetch(SCORE_API_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && typeof data === 'object') {
      remoteScores = data;
      for (const m of Object.keys(MODES)) {
        if (Array.isArray(data[m])) {
          try {
            localStorage.setItem(`neon_tetris_lb_${m}`, JSON.stringify(data[m]));
          } catch {}
        }
      }
      updateBestDisplay();
      if (!lbModalEl.classList.contains('hidden')) {
        const activeTab = document.querySelector('[data-lb-mode].active');
        renderLeaderboard(activeTab ? activeTab.dataset.lbMode : selectedMode);
      }
      updateTagNotice(welcomeTagInput.value, welcomeTagNotice);
      updateTagNotice(playerNameInput.value, tagNoticeEl);
    }
  } catch {}
}

async function submitRemoteScore(mode, name, value, lines) {
  try {
    const res = await fetch(SCORE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ mode, name, value, lines })
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data && typeof data === 'object') {
      remoteScores = data;
      for (const m of Object.keys(MODES)) {
        if (Array.isArray(data[m])) {
          try {
            localStorage.setItem(`neon_tetris_lb_${m}`, JSON.stringify(data[m]));
          } catch {}
        }
      }
      updateBestDisplay();
    }
  } catch {}
}

function tagExistsInLeaderboards(tag) {
  if (!tag) return false;
  return Object.keys(MODES).some((m) =>
    loadLeaderboard(m).some((item) => item.name === tag)
  );
}

function updateTagNotice(rawVal, noticeEl) {
  const tag = (rawVal || '').trim().toUpperCase().slice(0, 10);
  if (tag && tagExistsInLeaderboards(tag)) {
    noticeEl.textContent = `⚠ Tag "${tag}" exists — scores update its record.`;
  } else {
    noticeEl.textContent = '';
  }
}

function recordLeaderboard(mode, value, lines) {
  const rawList = loadLeaderboard(mode);
  const tag = getPlayerTag();

  // Deduplicate by tag, keeping best score (or fastest time for sprint)
  const byTag = new Map();
  for (const item of rawList) {
    const prev = byTag.get(item.name);
    const better = !prev || (mode === 'sprint' ? item.value < prev.value : item.value > prev.value);
    if (better) byTag.set(item.name, item);
  }

  const existing = byTag.get(tag);
  const shouldUpdate =
    !existing || (mode === 'sprint' ? value < existing.value : value > existing.value);
  if (shouldUpdate) {
    byTag.set(tag, { name: tag, value, lines, ts: Date.now() });
  }

  const list = Array.from(byTag.values());
  if (mode === 'sprint') {
    list.sort((a, b) => a.value - b.value);
  } else {
    list.sort((a, b) => b.value - a.value);
  }
  const top5 = list.slice(0, 5);
  try {
    localStorage.setItem(`neon_tetris_lb_${mode}`, JSON.stringify(top5));
  } catch {}
  remoteScores[mode] = top5;
  submitRemoteScore(mode, tag, value, lines);
  const idx = top5.findIndex((item) => item.name === tag);
  return idx >= 0 ? idx + 1 : null;
}

function renderLeaderboard(mode) {
  document.querySelectorAll('[data-lb-mode]').forEach((t) => {
    t.classList.toggle('active', t.dataset.lbMode === mode);
  });
  const list = loadLeaderboard(mode);
  if (list.length === 0) {
    lbListEl.innerHTML = '<div class="lb-empty">No runs recorded yet.<br/>Play a round to claim #1!</div>';
    return;
  }
  const medals = ['🥇', '🥈', '🥉', '#4', '#5'];
  lbListEl.innerHTML = list
    .map((item, i) => {
      const cls = i < 3 ? ` top${i + 1}` : '';
      const valText = mode === 'sprint' ? formatTime(item.value) : `${item.value}`;
      const safeName = item.name.replace(/[<>&"]/g, '');
      return `<div class="lb-row${cls}"><span class="lb-rank">${medals[i]}</span><span class="lb-name">${safeName}</span><span class="lb-score">${valText}</span></div>`;
    })
    .join('');
}

function openLeaderboard(mode = selectedMode) {
  if (isPlaying && !isPaused && !game.gameOver) {
    togglePause();
  }
  renderLeaderboard(mode);
  lbModalEl.classList.remove('hidden');
  syncRemoteLeaderboard();
}

function updateBestDisplay() {
  const best = loadBest(selectedMode);
  if (best === null) {
    bestRecordEl.textContent = '';
    return;
  }
  bestRecordEl.textContent =
    selectedMode === 'sprint'
      ? `🏆 BEST TIME: ${formatTime(best)}`
      : `🏆 HIGH SCORE: ${best}`;
}

function fitCanvas() {
  if (!app || !app.canvas) return;
  const rect = containerEl.getBoundingClientRect();
  const availW = Math.max(100, rect.width - 4);
  const availH = Math.max(100, rect.height - 4);
  const scale = Math.min(availW / BOARD_W, availH / BOARD_H);
  app.canvas.style.width = `${Math.floor(BOARD_W * scale)}px`;
  app.canvas.style.height = `${Math.floor(BOARD_H * scale)}px`;
}

function drawPreview(canvas, type, special = null) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!type) return;

  const shape = SHAPES[type];
  const color = '#' + PIECE_COLORS[type].toString(16).padStart(6, '0');
  const size = 16;
  const w = shape[0].length * size;
  const h = shape.length * size;
  const ox = (canvas.width - w) / 2;
  const oy = (canvas.height - h) / 2;

  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const x = ox + c * size;
      const y = oy + r * size;
      ctx.fillStyle = color;
      ctx.shadowColor = special ? '#ffd200' : color;
      ctx.shadowBlur = special ? 10 : 6;
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, size - 2, size - 2, 3);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + 3, y + 3, size - 6, 3);
    }
  }
}

function updateFeverBar() {
  if (game.feverTime > 0) {
    feverWrapEl.classList.add('active');
    feverFillEl.style.width = `${Math.min(100, (game.feverTime / 10) * 100)}%`;
    feverLabelEl.textContent = `🔥 FEVER 2× • ${game.feverTime.toFixed(1)}s`;
  } else {
    feverWrapEl.classList.remove('active');
    feverFillEl.style.width = `${game.feverCharge}%`;
    feverLabelEl.textContent = `FEVER ${Math.round(game.feverCharge)}%`;
  }
}

function updateHud() {
  scoreEl.textContent = game.score;
  levelEl.textContent = game.level;
  linesEl.textContent = game.lines;
  drawPreview(holdCanvas, game.holdType, null);
  drawPreview(nextCanvas, game.nextType, game.nextSpecial);
  updateFeverBar();
}

function updateBanner() {
  if (!isPlaying) {
    modeBannerEl.classList.add('hidden');
    return;
  }

  if (game.freezeTime > 0) {
    modeBannerEl.classList.remove('hidden', 'alert');
    modeBannerEl.textContent = `❄ FROZEN ${game.freezeTime.toFixed(1)}s`;
    return;
  }

  if (game.mode === 'sprint') {
    modeBannerEl.classList.remove('hidden', 'alert');
    modeBannerEl.textContent = `SPRINT ${game.lines}/40 • ${formatTime(game.elapsedTime)}`;
  } else if (game.mode === 'blitz') {
    modeBannerEl.classList.remove('hidden');
    modeBannerEl.classList.toggle('alert', game.blitzTimeLeft <= 15);
    modeBannerEl.textContent = `BLITZ • ${formatTime(game.blitzTimeLeft)}`;
  } else if (game.mode === 'chaos') {
    modeBannerEl.classList.remove('hidden');
    if (game.gravitySurgeTime > 0) {
      modeBannerEl.classList.add('alert');
      modeBannerEl.textContent = `⚡ GRAVITY SURGE ${game.gravitySurgeTime.toFixed(1)}s`;
    } else if (chaosTimer > 13) {
      modeBannerEl.classList.add('alert');
      const nextEvt = chaosNextIsGarbage ? 'GARBAGE RISE' : 'GRAVITY SURGE';
      modeBannerEl.textContent = `⚠ ${nextEvt} IN ${Math.ceil(16 - chaosTimer)}s`;
    } else {
      modeBannerEl.classList.remove('alert');
      modeBannerEl.textContent = '⚡ CHAOS MODE';
    }
  } else {
    modeBannerEl.classList.add('hidden');
  }
}

function createAnimatedBlock(type, isGarbage = false) {
  const frames = sheet.animations[`block_${type}`];
  const spr = new PIXI.AnimatedSprite(frames);
  spr.width = CELL;
  spr.height = CELL;
  spr.animationSpeed = isGarbage ? 0.04 : 0.14;
  if (isGarbage) spr.tint = 0x556688;
  spr.gotoAndPlay(Math.floor(Math.random() * frames.length));
  return spr;
}

function addCoinOverlay(cx, cy, idx) {
  const wrap = new PIXI.Container();
  wrap.x = cx * CELL + CELL / 2;
  wrap.y = cy * CELL + CELL / 2;

  const glow = new PIXI.Sprite(sheet.textures['particle_glow']);
  glow.anchor.set(0.5);
  glow.scale.set(0.45);
  glow.tint = 0xffd200;
  glow.alpha = 0.65;
  glow.blendMode = 'add';
  wrap.addChild(glow);

  const body = new PIXI.Graphics();
  const r = CELL * 0.34;
  body.circle(0, 0, r);
  body.fill(0xffd200);
  body.stroke({ width: 2, color: 0xfff6b3 });
  body.roundRect(-1.5, -r * 0.48, 3, r * 0.96, 1.5);
  body.fill(0xb87300);
  wrap.addChild(body);

  gridLayer.addChild(wrap);
  coinOverlays.push({ wrap, body, phase: idx * 1.4 });
}

function addClockOverlay(cx, cy, idx) {
  const wrap = new PIXI.Container();
  wrap.x = cx * CELL + CELL / 2;
  wrap.y = cy * CELL + CELL / 2;

  const glow = new PIXI.Sprite(sheet.textures['particle_glow']);
  glow.anchor.set(0.5);
  glow.scale.set(0.45);
  glow.tint = 0x00e6ff;
  glow.alpha = 0.6;
  glow.blendMode = 'add';
  wrap.addChild(glow);

  const body = new PIXI.Graphics();
  const r = CELL * 0.34;
  body.circle(0, 0, r);
  body.fill(0x09132e);
  body.stroke({ width: 2.2, color: 0x00e6ff });
  // Clock hands (12 o'clock & 3 o'clock)
  body.moveTo(0, 0).lineTo(0, -r * 0.55);
  body.moveTo(0, 0).lineTo(r * 0.45, 0);
  body.stroke({ width: 2, color: 0xffffff, cap: 'round' });
  wrap.addChild(body);

  gridLayer.addChild(wrap);
  clockOverlays.push({ wrap, body, phase: idx * 1.9 + 0.7 });
}

function addSpecialOverlay(x, y, special) {
  const labels = { x2: '2×', freeze: '❄', laser: '⚡' };
  const colors = { x2: 0xffd200, freeze: 0x80f5ff, laser: 0xffff66 };
  const txt = new PIXI.Text({
    text: labels[special] || '★',
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 13,
      fontWeight: '900',
      fill: colors[special] || 0xffffff,
      stroke: { color: 0x050814, width: 3 }
    }
  });
  txt.anchor.set(0.5);
  txt.x = x + CELL / 2;
  txt.y = y + CELL / 2;
  gridLayer.addChild(txt);
  specialOverlays.push(txt);
}

function syncBoardSprites() {
  for (const cn of coinOverlays) {
    gridLayer.removeChild(cn.wrap);
    cn.wrap.destroy({ children: true });
  }
  coinOverlays = [];

  for (const ck of clockOverlays) {
    gridLayer.removeChild(ck.wrap);
    ck.wrap.destroy({ children: true });
  }
  clockOverlays = [];

  for (const sp of specialOverlays) {
    gridLayer.removeChild(sp);
    sp.destroy();
  }
  specialOverlays = [];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = game.grid[r][c];
      const existing = lockedSprites[r][c];

      if (cell === null) {
        if (existing) {
          gridLayer.removeChild(existing);
          existing.destroy();
          lockedSprites[r][c] = null;
        }
      } else {
        const key = `${cell.type}_${cell.garbage ? 1 : 0}`;
        if (!existing || existing._cellKey !== key) {
          if (existing) {
            gridLayer.removeChild(existing);
            existing.destroy();
          }
          const spr = createAnimatedBlock(cell.type, cell.garbage);
          spr._cellKey = key;
          spr.x = c * CELL;
          spr.y = r * CELL;
          gridLayer.addChild(spr);
          lockedSprites[r][c] = spr;
        }
        if (cell.special) {
          addSpecialOverlay(c * CELL, r * CELL, cell.special);
        }
      }
    }
  }

  // Render rotating Fever coins & clocks
  game.coins.forEach((cn, idx) => {
    addCoinOverlay(cn.x, cn.y, idx);
  });
  game.clocks.forEach((ck, idx) => {
    addClockOverlay(ck.x, ck.y, idx);
  });

  for (const s of ghostSprites) {
    gridLayer.removeChild(s);
    s.destroy();
  }
  ghostSprites = [];

  for (const s of activeSprites) {
    gridLayer.removeChild(s);
    s.destroy();
  }
  activeSprites = [];

  if (!game.active || game.gameOver) return;

  const ghostY = game.getGhostY();
  const ghostCells = game.getActiveCells(ghostY);
  const ghostTex = sheet.textures['block_ghost'];
  for (const [gx, gy] of ghostCells) {
    if (gy < 0) continue;
    const gSpr = new PIXI.Sprite(ghostTex);
    gSpr.width = CELL;
    gSpr.height = CELL;
    gSpr.x = gx * CELL;
    gSpr.y = gy * CELL;
    gSpr.alpha = 0.45;
    gSpr.tint = PIECE_COLORS[game.active.type];
    gridLayer.addChild(gSpr);
    ghostSprites.push(gSpr);
  }

  const activeCells = game.getActiveCells();
  for (const [ax, ay, special] of activeCells) {
    if (ay < 0) continue;
    const spr = createAnimatedBlock(game.active.type);
    spr.x = ax * CELL;
    spr.y = ay * CELL;
    gridLayer.addChild(spr);
    activeSprites.push(spr);
    if (special) {
      addSpecialOverlay(ax * CELL, ay * CELL, special);
    }
  }
}

function triggerShake(magnitude, duration = 0.16) {
  shakeMagnitude = magnitude;
  shakeTime = duration;
}

function flushCollectedCoins() {
  const { coins, clocks, feverActivated } = game.consumeCollectedCoins();
  if (coins.length === 0 && clocks.length === 0 && !feverActivated) return;

  if (coins.length > 0) {
    for (const cn of coins) {
      particles.emitLockBurst([[cn.x, cn.y]], CELL, 0xffd200);
    }
    vibrate(15);
    sound.playSfx('line_clear');
    const label = game.feverTime > 0 && !feverActivated
      ? `🪙 +${(coins.length * 1.5).toFixed(1)}s FEVER!`
      : `🪙 +${coins.length * 25}% FEVER!`;
    const first = coins[0];
    particles.emitFloatingText((first.x + 0.5) * CELL, first.y * CELL, label, 0xffd200);
  }

  if (clocks.length > 0) {
    for (const ck of clocks) {
      particles.emitLockBurst([[ck.x, ck.y]], CELL, 0x00e6ff);
    }
    vibrate(15);
    sound.playSfx('rotate');
    const firstCk = clocks[0];
    const ckLabel = game.mode === 'blitz' ? `⏰ +${clocks.length * 5}s!` : '⏰ SLOWER!';
    particles.emitFloatingText((firstCk.x + 0.5) * CELL, firstCk.y * CELL, ckLabel, 0x00e6ff);
    updateBanner();
  }

  if (feverActivated) {
    particles.emitFloatingText(BOARD_W / 2, BOARD_H * 0.52, '🔥 FEVER 2×!', 0xffd200);
  }
  updateHud();
}

function handleLockResult(result) {
  if (!result) return;
  const {
    lockedCells,
    lockedType,
    clearedRows,
    collectedCoins,
    laserTriggered,
    freezeTriggered,
    x2Count,
    tSpin,
    feverActivated,
    combo,
    b2b,
    leveledUp
  } = result;

  flushCollectedCoins();

  if (lockedCells.length > 0) {
    const tint = game.feverTime > 0 ? 0xffd200 : PIECE_COLORS[lockedType];
    particles.emitLockBurst(lockedCells, CELL, tint);
  }

  if (collectedCoins && collectedCoins.length > 0) {
    for (const cn of collectedCoins) {
      particles.emitLockBurst([[cn.x, cn.y]], CELL, 0xffd200);
    }
    vibrate(15);
    const label = game.feverTime > 0 && !feverActivated
      ? `🪙 +${(collectedCoins.length * 1.5).toFixed(1)}s FEVER!`
      : `🪙 +${collectedCoins.length * 25}% FEVER!`;
    const first = collectedCoins[0];
    particles.emitFloatingText((first.x + 0.5) * CELL, first.y * CELL, label, 0xffd200);
    if (clearedRows.length === 0) {
      sound.playSfx('line_clear');
    }
  }

  if (laserTriggered) {
    particles.emitFloatingText(BOARD_W / 2, BOARD_H * 0.38, '⚡ LASER ROW!', 0xffff66);
  }
  if (freezeTriggered) {
    particles.emitFloatingText(BOARD_W / 2, BOARD_H * 0.24, '❄ FROZEN 5s!', 0x80f5ff);
  }
  if (feverActivated) {
    particles.emitFloatingText(BOARD_W / 2, BOARD_H * 0.52, '🔥 FEVER 2×!', 0xffd200);
  }

  if (clearedRows.length > 0) {
    const isTetris = clearedRows.length >= 4;
    sound.playSfx(isTetris || laserTriggered ? 'tetris' : 'line_clear');
    vibrate(isTetris || laserTriggered ? [30, 30, 50] : [20, 25, 30]);
    triggerShake(isTetris ? 7 : 3.5, isTetris ? 0.28 : 0.16);

    for (const r of clearedRows) {
      particles.emitLineClear((r + 0.5) * CELL, BOARD_W, isTetris || game.feverTime > 0);
    }

    const labels = ['', 'SINGLE!', 'DOUBLE!', 'TRIPLE!', 'TETRIS!'];
    const midRow = clearedRows[Math.floor(clearedRows.length / 2)];
    let msg = labels[clearedRows.length] || 'CLEAR!';
    if (tSpin) msg = '🌀 T-SPIN ' + msg;
    else if (b2b) msg = 'B2B ' + msg;
    if (x2Count > 0) msg += ` (${Math.pow(2, x2Count)}×)`;

    particles.emitFloatingText(
      BOARD_W / 2,
      (midRow + 0.5) * CELL,
      msg,
      isTetris ? 0xffd200 : 0x00e6ff
    );

    if (combo >= 1) {
      particles.emitFloatingText(
        BOARD_W / 2,
        (midRow + 0.5) * CELL + 28,
        `COMBO x${combo + 1}!`,
        0xff3c8a
      );
    }

    if (leveledUp) {
      particles.emitFloatingText(BOARD_W / 2, BOARD_H * 0.2, `LEVEL ${game.level}!`, 0x28eb6e);
    }
  } else {
    if (tSpin) {
      particles.emitFloatingText(BOARD_W / 2, BOARD_H * 0.45, '🌀 T-SPIN!', 0xbe3cff);
    }
    sound.playSfx('drop');
  }

  if (game.gameOver) {
    triggerGameOver();
  }
  updateHud();
  syncBoardSprites();
}

function triggerGameOver(customTitle = null) {
  isPlaying = false;
  sound.stopBgm();
  if (!game.won) sound.playSfx('gameover');
  else sound.playSfx('tetris');

  modeSelectorEl.classList.remove('hidden');
  let isNewBest = false;
  let lbRank = null;
  if (game.mode === 'sprint') {
    if (game.won) {
      const t = Number(game.elapsedTime.toFixed(1));
      isNewBest = saveBestIfBetter('sprint', t, true);
      lbRank = recordLeaderboard('sprint', t, game.lines);
      overlayTitle.textContent = 'SPRINT CLEAR!';
      overlaySub.innerHTML = `Time: <strong>${formatTime(game.elapsedTime)}</strong>${lbRank ? `<br/>🏆 RANK #${lbRank}!` : ''}`;
    } else {
      overlayTitle.textContent = 'GAME OVER';
      overlaySub.innerHTML = `Lines: ${game.lines}/40<br/>Score: <strong>${game.score}</strong>`;
    }
  } else {
    isNewBest = saveBestIfBetter(game.mode, game.score, false);
    if (game.score > 0) {
      lbRank = recordLeaderboard(game.mode, game.score, game.lines);
    }
    overlayTitle.textContent = customTitle || 'GAME OVER';
    overlaySub.innerHTML = `Score: <strong>${game.score}</strong> • Lines: ${game.lines}${isNewBest ? '<br/>🎉 NEW HIGH SCORE!' : lbRank ? `<br/>🏆 RANK #${lbRank}!` : ''}`;
  }

  updateBestDisplay();
  startBtn.textContent = 'PLAY AGAIN';
  overlayEl.classList.remove('hidden');
  updateBanner();
}

function performAction(action) {
  if (!isPlaying || isPaused || game.gameOver) return;

  switch (action) {
    case 'left':
      if (game.move(-1, 0)) {
        sound.playSfx('move');
        flushCollectedCoins();
        syncBoardSprites();
      }
      break;
    case 'right':
      if (game.move(1, 0)) {
        sound.playSfx('move');
        flushCollectedCoins();
        syncBoardSprites();
      }
      break;
    case 'down':
      if (game.move(0, 1)) {
        dropTimer = 0;
        flushCollectedCoins();
        updateHud();
        syncBoardSprites();
      } else {
        handleLockResult(game.lockActive());
      }
      break;
    case 'rotate':
      if (game.rotate()) {
        sound.playSfx('rotate');
        flushCollectedCoins();
        syncBoardSprites();
      }
      break;
    case 'hold':
      if (game.hold()) {
        sound.playSfx('rotate');
        updateHud();
        syncBoardSprites();
      }
      break;
    case 'drop': {
      const res = game.hardDrop();
      vibrate(18);
      if (res.lockedCells.length > 0) {
        const tint = game.feverTime > 0 ? 0xffd200 : PIECE_COLORS[res.lockedType];
        particles.emitHardDrop(res.lockedCells, CELL, tint);
        triggerShake(3, 0.12);
      }
      handleLockResult(res);
      dropTimer = 0;
      break;
    }
  }
}

async function startGame() {
  await sound.init();
  game.reset(selectedMode);
  dropTimer = 0;
  chaosTimer = 0;
  chaosNextIsGarbage = true;
  isPlaying = true;
  isPaused = false;
  pauseBtn.textContent = '⏸';
  overlayEl.classList.add('hidden');
  updateHud();
  updateBanner();
  syncBoardSprites();
  sound.startBgm();
  sound.setBgmRate(1.0);
}

function togglePause() {
  if (!isPlaying || game.gameOver) return;
  isPaused = !isPaused;
  pauseBtn.textContent = isPaused ? '▶' : '⏸';
  if (isPaused) {
    sound.stopBgm();
    modeSelectorEl.classList.add('hidden');
    overlayTitle.textContent = 'PAUSED';
    overlaySub.textContent = MODES[game.mode].desc;
    startBtn.textContent = 'RESUME';
    overlayEl.classList.remove('hidden');
  } else {
    overlayEl.classList.add('hidden');
    sound.startBgm();
  }
}

function setupControls() {
  document.querySelectorAll('.mode-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.mode-pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      selectedMode = pill.dataset.mode;
      overlaySub.textContent = MODES[selectedMode].desc;
      updateBestDisplay();
    });
  });

  playerNameInput.addEventListener('input', () => {
    updateTagNotice(playerNameInput.value, tagNoticeEl);
    try {
      localStorage.setItem('neon_tetris_tag', getPlayerTag());
    } catch {}
  });

  saveTagBtn.addEventListener('click', saveWelcomeTag);
  welcomeTagInput.addEventListener('input', () => {
    updateTagNotice(welcomeTagInput.value, welcomeTagNotice);
  });
  welcomeTagInput.addEventListener('keydown', (e) => {
    if (e.code === 'Enter') {
      e.preventDefault();
      saveWelcomeTag();
    }
  });

  openLbBtn.addEventListener('click', () => openLeaderboard(selectedMode));
  lbBtn.addEventListener('click', () => openLeaderboard(isPlaying ? game.mode : selectedMode));
  closeLbBtn.addEventListener('click', () => lbModalEl.classList.add('hidden'));

  document.querySelectorAll('[data-lb-mode]').forEach((tab) => {
    tab.addEventListener('click', () => renderLeaderboard(tab.dataset.lbMode));
  });

  startBtn.addEventListener('click', async () => {
    if (isPaused && isPlaying) {
      togglePause();
    } else {
      await startGame();
    }
  });

  muteBtn.addEventListener('click', () => {
    const muted = sound.toggleMute();
    muteBtn.textContent = muted ? '🔇' : '🔊';
  });

  pauseBtn.addEventListener('click', togglePause);

  const repeatable = new Set(['left', 'right', 'down']);
  document.querySelectorAll('.ctrl-btn').forEach((btn) => {
    const action = btn.dataset.action;
    let holdTimeout = null;
    let repeatInterval = null;

    const clearRepeat = () => {
      btn.classList.remove('pressed');
      if (holdTimeout) clearTimeout(holdTimeout);
      if (repeatInterval) clearInterval(repeatInterval);
      holdTimeout = null;
      repeatInterval = null;
    };

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      performAction(action);
      if (repeatable.has(action)) {
        holdTimeout = setTimeout(() => {
          repeatInterval = setInterval(() => performAction(action), action === 'down' ? 55 : 85);
        }, 160);
      }
    });

    btn.addEventListener('pointerup', clearRepeat);
    btn.addEventListener('pointercancel', clearRepeat);
    btn.addEventListener('pointerleave', clearRepeat);
  });

  let touchStartX = 0;
  let touchStartY = 0;
  let lastStepX = 0;
  let lastStepY = 0;
  let touchStartTime = 0;
  let moved = false;

  app.canvas.addEventListener('pointerdown', (e) => {
    touchStartX = lastStepX = e.clientX;
    touchStartY = lastStepY = e.clientY;
    touchStartTime = performance.now();
    moved = false;
  });

  app.canvas.addEventListener('pointermove', (e) => {
    if (!isPlaying || isPaused) return;
    const dx = e.clientX - lastStepX;
    const dy = e.clientY - lastStepY;
    const stepThreshold = 26;

    if (Math.abs(dx) >= stepThreshold) {
      performAction(dx > 0 ? 'right' : 'left');
      lastStepX = e.clientX;
      moved = true;
    }
    if (dy >= stepThreshold) {
      performAction('down');
      lastStepY = e.clientY;
      moved = true;
    }
  });

  app.canvas.addEventListener('pointerup', (e) => {
    if (!isPlaying || isPaused) return;
    const totalDx = e.clientX - touchStartX;
    const totalDy = e.clientY - touchStartY;
    const elapsed = performance.now() - touchStartTime;

    if (!moved && Math.hypot(totalDx, totalDy) < 14 && elapsed < 260) {
      performAction('rotate');
    } else if (totalDy > 90 && elapsed < 240 && Math.abs(totalDx) < 50) {
      performAction('drop');
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP') {
      togglePause();
      return;
    }
    if (!isPlaying || isPaused) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    switch (e.code) {
      case 'ArrowLeft': performAction('left'); break;
      case 'ArrowRight': performAction('right'); break;
      case 'ArrowDown': performAction('down'); break;
      case 'ArrowUp':
      case 'KeyX': performAction('rotate'); break;
      case 'Space': performAction('drop'); break;
      case 'KeyC':
      case 'ShiftLeft': performAction('hold'); break;
    }
  });
}

async function init() {
  app = new PIXI.Application();
  await app.init({
    width: BOARD_W,
    height: BOARD_H,
    backgroundColor: 0x090d1e,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true
  });

  containerEl.appendChild(app.canvas);
  fitCanvas();
  window.addEventListener('resize', fitCanvas);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(fitCanvas).observe(containerEl);
  }

  sheet = await PIXI.Assets.load('assets/sprites/blocks.json');

  boardLayer = new PIXI.Container();
  app.stage.addChild(boardLayer);

  particles = new ParticleSystem(BOARD_W, BOARD_H, {
    spark: sheet.textures['particle_spark'],
    shard: sheet.textures['particle_shard'],
    glow: sheet.textures['particle_glow']
  });
  boardLayer.addChild(particles.bgContainer);

  const gridBg = new PIXI.Graphics();
  for (let c = 1; c < COLS; c++) {
    gridBg.moveTo(c * CELL, 0).lineTo(c * CELL, BOARD_H);
  }
  for (let r = 1; r < ROWS; r++) {
    gridBg.moveTo(0, r * CELL).lineTo(BOARD_W, r * CELL);
  }
  gridBg.stroke({ width: 1, color: 0x1c284d, alpha: 0.45 });
  gridBg.rect(0.5, 0.5, BOARD_W - 1, BOARD_H - 1);
  gridBg.stroke({ width: 2, color: 0x00e6ff, alpha: 0.35 });
  boardLayer.addChild(gridBg);

  gridLayer = new PIXI.Container();
  boardLayer.addChild(gridLayer);
  boardLayer.addChild(particles.fxContainer);

  dangerBorder = new PIXI.Graphics();
  dangerBorder.rect(1, 1, BOARD_W - 2, BOARD_H - 2);
  dangerBorder.stroke({ width: 3, color: 0xff3755, alpha: 1 });
  dangerBorder.alpha = 0;
  boardLayer.addChild(dangerBorder);

  setupControls();
  const hasTag = loadPlayerTag();
  if (!hasTag) {
    tagModalEl.classList.remove('hidden');
    setTimeout(() => welcomeTagInput.focus(), 50);
  }
  updateBestDisplay();
  updateHud();
  syncRemoteLeaderboard();

  let pulseTime = 0;
  app.ticker.add((ticker) => {
    const dt = ticker.deltaMS / 1000;
    pulseTime += dt;
    particles.update(dt);

    for (const cn of coinOverlays) {
      cn.body.scale.x = Math.cos(pulseTime * 4.5 + cn.phase);
      cn.wrap.y += Math.sin(pulseTime * 3 + cn.phase) * 0.08;
    }
    for (const ck of clockOverlays) {
      ck.body.scale.x = Math.cos(pulseTime * 3.8 + ck.phase);
      ck.wrap.y += Math.sin(pulseTime * 2.8 + ck.phase) * 0.08;
    }
    for (const sp of specialOverlays) {
      sp.scale.set(0.92 + 0.12 * Math.sin(pulseTime * 6));
    }

    if (shakeTime > 0) {
      shakeTime -= dt;
      const mag = shakeMagnitude * Math.max(0, shakeTime / 0.2);
      boardLayer.x = (Math.random() - 0.5) * mag * 2;
      boardLayer.y = (Math.random() - 0.5) * mag * 2;
    } else {
      boardLayer.x = 0;
      boardLayer.y = 0;
    }

    if (isPlaying && !isPaused && !game.gameOver) {
      game.elapsedTime += dt;

      if (game.feverTime > 0) {
        game.feverTime = Math.max(0, game.feverTime - dt);
        updateFeverBar();
      }

      if (game.freezeTime > 0) {
        game.freezeTime = Math.max(0, game.freezeTime - dt);
      }

      const inDanger = game.isDangerZone();
      dangerBorder.alpha = inDanger ? 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(pulseTime * 10)) : 0;

      // Dynamic BGM tempo
      if (inDanger || game.gravitySurgeTime > 0) {
        sound.setBgmRate(1.12);
      } else if (game.feverTime > 0) {
        sound.setBgmRate(1.06);
      } else {
        sound.setBgmRate(1.0);
      }

      if (game.mode === 'blitz' && game.freezeTime <= 0) {
        game.blitzTimeLeft -= dt;
        if (game.blitzTimeLeft <= 0) {
          game.blitzTimeLeft = 0;
          game.gameOver = true;
          triggerGameOver('TIME UP!');
          return;
        }
      }

      if (game.mode === 'chaos' && game.freezeTime <= 0) {
        if (game.gravitySurgeTime > 0) {
          game.gravitySurgeTime = Math.max(0, game.gravitySurgeTime - dt);
        }
        chaosTimer += dt;
        if (chaosTimer >= 16) {
          chaosTimer = 0;
          if (chaosNextIsGarbage) {
            const ok = game.addGarbageRow();
            triggerShake(4, 0.2);
            sound.playSfx('drop');
            particles.emitFloatingText(BOARD_W / 2, BOARD_H - 36, '⚠ GARBAGE!', 0xff3755);
            syncBoardSprites();
            if (!ok && game.gameOver) {
              triggerGameOver();
              return;
            }
          } else {
            game.gravitySurgeTime = 8;
            sound.playSfx('rotate');
            particles.emitFloatingText(BOARD_W / 2, BOARD_H * 0.3, '⚡ SURGE!', 0xffd200);
          }
          chaosNextIsGarbage = !chaosNextIsGarbage;
        }
      }

      updateBanner();

      dropTimer += dt;
      if (dropTimer >= game.getDropInterval()) {
        dropTimer = 0;
        if (!game.move(0, 1)) {
          handleLockResult(game.lockActive());
        } else {
          flushCollectedCoins();
          syncBoardSprites();
        }
      }
    }
  });
}

init();
