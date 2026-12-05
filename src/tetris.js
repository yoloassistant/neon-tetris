export const COLS = 10;
export const ROWS = 20;

export const MODES = {
  endless: { label: 'ENDLESS', desc: 'Combos, Fever coins, Overdrive & special blocks.' },
  sprint: { label: 'SPRINT 40', desc: 'Clear 40 lines as fast as you can!' },
  blitz: { label: 'BLITZ 2:00', desc: '2-min score attack with Fever coins & ❄ freeze!' },
  chaos: { label: 'CHAOS', desc: 'Fever coins, special blocks, garbage & surges!' }
};

export const PIECE_COLORS = {
  I: 0x00e6ff,
  O: 0xffd200,
  T: 0xbe3cff,
  S: 0x28eb6e,
  Z: 0xff3755,
  J: 0x3278ff,
  L: 0xff8c19
};

export const SHAPES = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0]
  ],
  O: [
    [1, 1],
    [1, 1]
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0]
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0]
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0]
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0]
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0]
  ]
};

const TYPES = Object.keys(SHAPES);
const SPECIAL_TYPES = ['x2', 'freeze', 'laser'];

function rotateMatrixCW(mat) {
  const n = mat.length;
  const res = Array.from({ length: n }, () => Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      res[c][n - 1 - r] = mat[r][c];
    }
  }
  return res;
}

export class TetrisGame {
  constructor(mode = 'endless') {
    this.mode = mode;
    this.reset(mode);
  }

  reset(mode = this.mode) {
    this.mode = mode;
    this.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    this.bag = [];
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.combo = -1;
    this.backToBack = false;
    this.gameOver = false;
    this.won = false;
    this.holdType = null;
    this.holdUsed = false;
    this.elapsedTime = 0;
    this.blitzTimeLeft = 120;
    this.gravitySurgeTime = 0;
    this.freezeTime = 0;
    this.feverCharge = 0;
    this.feverTime = 0;
    this.coins = [];
    this.lastCollectedCoins = [];
    this.clocks = [];
    this.lastCollectedClocks = [];
    this.slowBonus = 0;
    this.justActivatedFever = false;
    this.locksSinceCoin = 0;
    this.locksSinceClock = 0;
    this.lastMoveWasRotate = false;
    this.nextType = this.drawFromBag();
    this.nextSpecial = this.rollSpecial();
    this.active = null;
    this.spawnNext();
    this.spawnCoin();
  }

  rollSpecial() {
    if (this.mode === 'sprint') return null;
    const chance = this.mode === 'chaos' ? 0.28 : 0.20;
    if (Math.random() >= chance) return null;
    return SPECIAL_TYPES[Math.floor(Math.random() * SPECIAL_TYPES.length)];
  }

  drawFromBag() {
    if (this.bag.length === 0) {
      this.bag = [...TYPES];
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
    }
    return this.bag.pop();
  }

  spawnPiece(type, special = null) {
    const base = SHAPES[type];
    const filled = [];
    const matrix = base.map((row, r) =>
      row.map((val, c) => {
        if (!val) return 0;
        filled.push([r, c]);
        return 1;
      })
    );
    if (special && filled.length > 0) {
      const [sr, sc] = filled[Math.floor(Math.random() * filled.length)];
      matrix[sr][sc] = special;
    }

    const x = Math.floor((COLS - matrix[0].length) / 2);
    const y = type === 'I' ? -1 : 0;
    const piece = { type, matrix, x, y };
    this.lastMoveWasRotate = false;
    if (!this.isValid(piece.matrix, piece.x, piece.y)) {
      this.gameOver = true;
      this.active = piece;
      return false;
    }
    this.active = piece;
    return true;
  }

  spawnNext() {
    const type = this.nextType;
    const special = this.nextSpecial;
    this.nextType = this.drawFromBag();
    this.nextSpecial = this.rollSpecial();
    this.holdUsed = false;
    return this.spawnPiece(type, special);
  }

  isValid(matrix, offsetX, offsetY) {
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const nx = offsetX + c;
        const ny = offsetY + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return false;
        if (ny >= 0 && this.grid[ny][nx] !== null) return false;
      }
    }
    return true;
  }

  move(dx, dy) {
    if (this.gameOver || !this.active) return false;
    if (this.isValid(this.active.matrix, this.active.x + dx, this.active.y + dy)) {
      this.active.x += dx;
      this.active.y += dy;
      this.lastMoveWasRotate = false;
      if (dy > 0) {
        this.score += this.feverTime > 0 ? 2 : 1;
      }
      this.collectCoinsOnCells(this.getActiveCells());
      return true;
    }
    return false;
  }

  rotate() {
    if (this.gameOver || !this.active || this.active.type === 'O') return false;
    const rotated = rotateMatrixCW(this.active.matrix);
    const kicks = this.active.type === 'I'
      ? [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]]
      : [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1]];

    for (const [kx, ky] of kicks) {
      if (this.isValid(rotated, this.active.x + kx, this.active.y + ky)) {
        this.active.matrix = rotated;
        this.active.x += kx;
        this.active.y += ky;
        this.lastMoveWasRotate = true;
        this.collectCoinsOnCells(this.getActiveCells());
        return true;
      }
    }
    return false;
  }

  hold() {
    if (this.gameOver || !this.active || this.holdUsed) return false;
    const currentType = this.active.type;
    if (this.holdType === null) {
      this.holdType = currentType;
      this.spawnNext();
    } else {
      const swap = this.holdType;
      this.holdType = currentType;
      this.spawnPiece(swap, null);
    }
    this.holdUsed = true;
    return true;
  }

  getGhostY() {
    if (!this.active) return 0;
    let gy = this.active.y;
    while (this.isValid(this.active.matrix, this.active.x, gy + 1)) {
      gy++;
    }
    return gy;
  }

  getActiveCells(overrideY = null) {
    if (!this.active) return [];
    const cells = [];
    const baseY = overrideY !== null ? overrideY : this.active.y;
    const m = this.active.matrix;
    for (let r = 0; r < m.length; r++) {
      for (let c = 0; c < m[r].length; c++) {
        if (m[r][c]) {
          const special = typeof m[r][c] === 'string' ? m[r][c] : null;
          cells.push([this.active.x + c, baseY + r, special]);
        }
      }
    }
    return cells;
  }

  isTSpin() {
    if (!this.active || this.active.type !== 'T' || !this.lastMoveWasRotate) return false;
    const cx = this.active.x + 1;
    const cy = this.active.y + 1;
    const corners = [
      [cx - 1, cy - 1],
      [cx + 1, cy - 1],
      [cx - 1, cy + 1],
      [cx + 1, cy + 1]
    ];
    let blocked = 0;
    for (const [x, y] of corners) {
      if (x < 0 || x >= COLS || y >= ROWS || (y >= 0 && this.grid[y][x] !== null)) {
        blocked++;
      }
    }
    return blocked >= 3;
  }

  isDangerZone() {
    for (let r = 0; r < 4; r++) {
      if (this.grid[r].some((cell) => cell !== null)) return true;
    }
    return false;
  }

  spawnCoin() {
    if (this.gameOver || this.coins.length >= 3) return null;
    const candidates = [];
    for (let r = 6; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS; c++) {
        if (
          this.grid[r][c] === null &&
          !this.coins.some((cn) => cn.x === c && cn.y === r) &&
          !this.clocks.some((ck) => ck.x === c && ck.y === r)
        ) {
          candidates.push([c, r]);
        }
      }
    }
    if (candidates.length === 0) return null;
    const [cx, cy] = candidates[Math.floor(Math.random() * candidates.length)];
    const coin = { x: cx, y: cy };
    this.coins.push(coin);
    return coin;
  }

  spawnClock() {
    if (this.mode === 'sprint' || this.gameOver || this.clocks.length >= 2) return null;
    const candidates = [];
    for (let r = 6; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS; c++) {
        if (
          this.grid[r][c] === null &&
          !this.coins.some((cn) => cn.x === c && cn.y === r) &&
          !this.clocks.some((ck) => ck.x === c && ck.y === r)
        ) {
          candidates.push([c, r]);
        }
      }
    }
    if (candidates.length === 0) return null;
    const [cx, cy] = candidates[Math.floor(Math.random() * candidates.length)];
    const clock = { x: cx, y: cy };
    this.clocks.push(clock);
    return clock;
  }

  addGarbageRow() {
    if (this.gameOver) return false;
    if (this.grid[0].some((cell) => cell !== null)) {
      this.gameOver = true;
      return false;
    }
    this.grid.shift();
    const gap = Math.floor(Math.random() * COLS);
    const garbageRow = Array.from({ length: COLS }, (_, c) =>
      c === gap ? null : { type: 'J', garbage: true, special: null }
    );
    this.grid.push(garbageRow);

    // Shift coins and clocks up by 1 row with the rising garbage
    this.coins = this.coins
      .map((cn) => ({ x: cn.x, y: cn.y - 1 }))
      .filter((cn) => cn.y >= 0);
    this.clocks = this.clocks
      .map((ck) => ({ x: ck.x, y: ck.y - 1 }))
      .filter((ck) => ck.y >= 0);

    if (this.active && !this.isValid(this.active.matrix, this.active.x, this.active.y)) {
      this.active.y -= 1;
      if (!this.isValid(this.active.matrix, this.active.x, this.active.y)) {
        this.gameOver = true;
      }
    }
    return true;
  }

  collectCoinsOnCells(cells) {
    if (this.coins.length === 0 || cells.length === 0) return [];
    const hit = [];
    this.coins = this.coins.filter((cn) => {
      const touched = cells.some(([cx, cy]) => cx === cn.x && cy === cn.y);
      if (touched) {
        hit.push(cn);
        return false;
      }
      return true;
    });

    if (hit.length > 0) {
      this.score += hit.length * 100 * this.level;
      if (this.feverTime > 0) {
        this.feverTime += hit.length * 1.5;
      } else {
        this.feverCharge = Math.min(100, this.feverCharge + hit.length * 25);
        if (this.feverCharge >= 100) {
          this.feverCharge = 0;
          this.feverTime = 10;
          this.justActivatedFever = true;
        }
      }
      this.lastCollectedCoins.push(...hit);
    }

    if (this.clocks.length > 0) {
      const hitClocks = [];
      this.clocks = this.clocks.filter((ck) => {
        const touched = cells.some(([cx, cy]) => cx === ck.x && cy === ck.y);
        if (touched) {
          hitClocks.push(ck);
          return false;
        }
        return true;
      });
      if (hitClocks.length > 0) {
        for (const ck of hitClocks) {
          if (this.mode === 'blitz') {
            this.blitzTimeLeft += 5;
          } else {
            this.slowBonus = Math.min(0.28, this.slowBonus + 0.06);
          }
        }
        this.lastCollectedClocks.push(...hitClocks);
      }
    }

    return hit;
  }

  consumeCollectedCoins() {
    const coins = this.lastCollectedCoins;
    const clocks = this.lastCollectedClocks;
    const feverActivated = this.justActivatedFever;
    this.lastCollectedCoins = [];
    this.lastCollectedClocks = [];
    this.justActivatedFever = false;
    return { coins, clocks, feverActivated };
  }

  hardDrop() {
    if (this.gameOver || !this.active) {
      return { dropped: 0, lockedCells: [], clearedRows: [] };
    }
    const startY = this.active.y;
    const ghostY = this.getGhostY();
    for (let y = startY; y <= ghostY; y++) {
      this.collectCoinsOnCells(this.getActiveCells(y));
    }
    const dropped = ghostY - startY;
    this.active.y = ghostY;
    this.lastMoveWasRotate = false;
    this.score += dropped * (this.feverTime > 0 ? 4 : 2);
    const result = this.lockActive();
    return { dropped, ...result };
  }

  lockActive() {
    const tSpin = this.isTSpin();
    const lockedCells = [];
    const laserRows = new Set();
    const lockedType = this.active.type;
    const m = this.active.matrix;

    for (let r = 0; r < m.length; r++) {
      for (let c = 0; c < m[r].length; c++) {
        if (!m[r][c]) continue;
        const gx = this.active.x + c;
        const gy = this.active.y + r;
        const special = typeof m[r][c] === 'string' ? m[r][c] : null;
        if (gy >= 0 && gy < ROWS && gx >= 0 && gx < COLS) {
          this.grid[gy][gx] = { type: lockedType, garbage: false, special };
          lockedCells.push([gx, gy]);
          if (special === 'laser') {
            laserRows.add(gy);
          }
        }
      }
    }

    const fullRows = [];
    for (let r = ROWS - 1; r >= 0; r--) {
      if (this.grid[r].every((cell) => cell !== null) || laserRows.has(r)) {
        fullRows.push(r);
      }
    }
    // Sort descending so splice removes from bottom up cleanly
    const clearedRows = [...new Set(fullRows)].sort((a, b) => b - a);
    const laserTriggered = laserRows.size > 0;

    // Collect coins & clocks touched by cleared rows
    const clearedRowSet = new Set(clearedRows);
    const collectedCoins = [];
    this.coins = this.coins.filter((cn) => {
      const hitByPiece = lockedCells.some(([lx, ly]) => lx === cn.x && ly === cn.y);
      const hitByClear = clearedRowSet.has(cn.y);
      if (hitByPiece || hitByClear) {
        collectedCoins.push(cn);
        return false;
      }
      return true;
    });
    if (collectedCoins.length > 0) {
      this.lastCollectedCoins.push(...collectedCoins);
    }

    const collectedClocks = [];
    this.clocks = this.clocks.filter((ck) => {
      const hitByPiece = lockedCells.some(([lx, ly]) => lx === ck.x && ly === ck.y);
      const hitByClear = clearedRowSet.has(ck.y);
      if (hitByPiece || hitByClear) {
        collectedClocks.push(ck);
        return false;
      }
      return true;
    });
    if (collectedClocks.length > 0) {
      for (const _ of collectedClocks) {
        if (this.mode === 'blitz') this.blitzTimeLeft += 5;
        else this.slowBonus = Math.min(0.28, this.slowBonus + 0.06);
      }
      this.lastCollectedClocks.push(...collectedClocks);
    }

    let x2Count = 0;
    let freezeTriggered = false;

    if (clearedRows.length > 0) {
      for (const r of clearedRows) {
        for (let c = 0; c < COLS; c++) {
          const cell = this.grid[r][c];
          if (!cell) continue;
          if (cell.special === 'x2') x2Count++;
          if (cell.special === 'freeze') freezeTriggered = true;
        }
      }

      for (const r of clearedRows) {
        this.grid.splice(r, 1);
      }
      for (let i = 0; i < clearedRows.length; i++) {
        this.grid.unshift(Array(COLS).fill(null));
      }

      // Shift remaining coins and clocks down for cleared rows below them
      for (const cn of this.coins) {
        let shift = 0;
        for (const r of clearedRows) {
          if (cn.y < r) shift++;
        }
        cn.y += shift;
      }
      for (const ck of this.clocks) {
        let shift = 0;
        for (const r of clearedRows) {
          if (ck.y < r) shift++;
        }
        ck.y += shift;
      }

      const prevLevel = this.level;
      this.combo += 1;
      const isTetris = clearedRows.length >= 4;
      const b2bMult = isTetris && this.backToBack ? 1.5 : 1.0;
      this.backToBack = isTetris;

      if (freezeTriggered) {
        this.freezeTime = 5;
      }

      // Fever charge from clears + coins
      let feverActivated = false;
      const coinFever = collectedCoins.length * 25;
      if (this.feverTime > 0) {
        this.feverTime += collectedCoins.length * 1.5;
      } else {
        const chargeGain = ([0, 18, 34, 52, 75][clearedRows.length] || 75) + Math.max(0, this.combo) * 10 + coinFever;
        this.feverCharge = Math.min(100, this.feverCharge + chargeGain);
        if (this.feverCharge >= 100) {
          this.feverCharge = 0;
          this.feverTime = 10;
          feverActivated = true;
        }
      }

      const lineScores = [0, 100, 300, 500, 800];
      const baseEarned = (lineScores[clearedRows.length] || 800) * this.level;
      const tSpinBonus = tSpin ? 400 * this.level : 0;
      const comboBonus = this.combo > 0 ? this.combo * 50 * this.level : 0;
      const coinBonus = collectedCoins.length * 100 * this.level;

      const x2Mult = x2Count > 0 ? Math.pow(2, x2Count) : 1;
      const feverMult = this.feverTime > 0 ? 2 : 1;

      const totalGain = Math.round((baseEarned * b2bMult + tSpinBonus + comboBonus) * x2Mult * feverMult) + coinBonus;
      this.score += totalGain;

      this.lines += clearedRows.length;
      this.level = Math.floor(this.lines / 10) + 1;
      const leveledUp = this.level > prevLevel;

      this.locksSinceCoin += 1;
      if (this.locksSinceCoin >= 4) {
        this.locksSinceCoin = 0;
        this.spawnCoin();
      }
      this.locksSinceClock += 1;
      if (this.locksSinceClock >= 6) {
        this.locksSinceClock = 0;
        this.spawnClock();
      }

      if (this.mode === 'sprint' && this.lines >= 40) {
        this.won = true;
        this.gameOver = true;
      }

      if (!this.gameOver) this.spawnNext();
      return {
        lockedCells,
        lockedType,
        clearedRows,
        collectedCoins,
        laserTriggered,
        freezeTriggered,
        x2Count,
        tSpin,
        feverActivated,
        combo: this.combo,
        b2b: b2bMult > 1,
        leveledUp
      };
    }

    // No lines cleared, but check coin collection & T-Spin
    let feverActivated = false;
    if (collectedCoins.length > 0) {
      this.score += collectedCoins.length * 100 * this.level;
      if (this.feverTime > 0) {
        this.feverTime += collectedCoins.length * 1.5;
      } else {
        this.feverCharge = Math.min(100, this.feverCharge + collectedCoins.length * 25);
        if (this.feverCharge >= 100) {
          this.feverCharge = 0;
          this.feverTime = 10;
          feverActivated = true;
        }
      }
    }

    if (tSpin) {
      this.score += 150 * this.level * (this.feverTime > 0 ? 2 : 1);
    }

    this.combo = -1;
    this.locksSinceCoin += 1;
    if (this.locksSinceCoin >= 4) {
      this.locksSinceCoin = 0;
      this.spawnCoin();
    }
    this.locksSinceClock += 1;
    if (this.locksSinceClock >= 6) {
      this.locksSinceClock = 0;
      this.spawnClock();
    }

    if (!this.gameOver) this.spawnNext();
    return {
      lockedCells,
      lockedType,
      clearedRows,
      collectedCoins,
      laserTriggered: false,
      freezeTriggered: false,
      x2Count: 0,
      tSpin,
      feverActivated,
      combo: -1,
      b2b: false,
      leveledUp: false
    };
  }

  getDropInterval() {
    const timeFactor = this.elapsedTime * 0.0045;
    const lineFactor = this.lines * 0.008;
    let base = Math.min(0.78, Math.max(0.045, 0.78 - timeFactor - lineFactor + this.slowBonus));
    if (this.gravitySurgeTime > 0) base = Math.max(0.04, base * 0.45);
    if (this.feverTime > 0) base *= 1.25;
    return base;
  }
}
