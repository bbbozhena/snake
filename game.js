'use strict';

// ─── Constants ───────────────────────────────────────────────────────────────

const CELL_SIZE     = 30;
const GRID_W        = 20;
const GRID_H        = 20;
const CANVAS_W      = GRID_W * CELL_SIZE; // 600
const CANVAS_H      = GRID_H * CELL_SIZE; // 600
const INIT_INTERVAL = 150;               // ms per step
const INIT_LENGTH   = 3;
const MIN_INTERVAL  = 50;               // speed cap

const MODES = { CLASSIC:'classic', GOD:'god', WALLS:'walls', PORTAL:'portal', SPEED:'speed' };

const DIR = {
  UP:    { x: 0, y: -1 },
  DOWN:  { x: 0, y:  1 },
  LEFT:  { x: -1, y: 0 },
  RIGHT: { x:  1, y: 0 },
};

const CLR = {
  BG:         0x010409,
  GRID_LINE:  0x21262d,
  HEAD:       0x3fb950,
  BODY:       0x196c2e,
  BODY_GLOW:  0x238636,
  FOOD:       0xf85149,
  FOOD2:      0xf0883e,   // second food in Portal mode
  WALL_CELL:  0x6e7681,
  OVERLAY_BG: 0x000000,
};

// ─── Vector2 ─────────────────────────────────────────────────────────────────

class Vector2 {
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }

  equals(v) { return this.x === v.x && this.y === v.y; }
  clone()   { return new Vector2(this.x, this.y); }
}

// ─── Snake ───────────────────────────────────────────────────────────────────

class Snake {
  /**
   * @param {number} cx  - starting centre column
   * @param {number} cy  - starting centre row
   * @param {number} len - initial body length
   */
  constructor(cx, cy, len) {
    this.dir      = { ...DIR.RIGHT };
    this._nextDir = { ...DIR.RIGHT };
    this.body     = [];
    // build body going left-to-right, head at (cx, cy)
    for (let i = len - 1; i >= 0; i--) {
      this.body.push(new Vector2(cx - i, cy));
    }
  }

  /** Current head cell. */
  get head() { return this.body[this.body.length - 1]; }

  /**
   * Queue a direction change.
   * Prevents 180° reversal by comparing against _nextDir (guards double-tap bug).
   */
  queueDir(d) {
    if (d.x !== -this._nextDir.x || d.y !== -this._nextDir.y) {
      this._nextDir = d;
    }
  }

  /** Returns the position the head would occupy next tick (before collision checks). */
  peekNext() {
    return new Vector2(this.head.x + this._nextDir.x, this.head.y + this._nextDir.y);
  }

  /**
   * Commit one step: add newHead to the front, remove tail unless growing.
   * @param {Vector2}  newHead
   * @param {boolean}  grow
   */
  step(newHead, grow) {
    this.dir = { ...this._nextDir };
    this.body.push(newHead.clone());
    if (!grow) this.body.shift();
  }

  /**
   * Returns true if pos coincides with any segment except the tail tip
   * (the tail tip will vacate this tick, so it is safe to move there).
   */
  hitsBody(pos) {
    return this.body.slice(1).some(c => c.equals(pos));
  }
}

// ─── ScoreManager ────────────────────────────────────────────────────────────

class ScoreManager {
  constructor() {
    this.current = 0;
    this.best    = +(localStorage.getItem('snakeBest') || 0);
  }

  add() {
    this.current++;
    if (this.current > this.best) {
      this.best = this.current;
      localStorage.setItem('snakeBest', this.best);
    }
  }

  reset() { this.current = 0; }
}

// ─── Renderer ────────────────────────────────────────────────────────────────

class Renderer {
  /** @param {PIXI.Application} app */
  constructor(app) {
    this.app = app;

    // Ordered layers (drawn bottom-to-top)
    const names = ['bg', 'walls', 'food', 'snake', 'overlay'];
    this._g = {};
    names.forEach(n => {
      const g = new PIXI.Graphics();
      app.stage.addChild(g);
      this._g[n] = g;
    });

    this._overlayText = new PIXI.Text('', {
      fontFamily:         'Segoe UI, system-ui, monospace',
      fontSize:           24,
      fontWeight:         'bold',
      fill:               0xffffff,
      align:              'center',
      dropShadow:         true,
      dropShadowBlur:     8,
      dropShadowColor:    0x000000,
      dropShadowDistance: 2,
    });
    this._overlayText.anchor.set(0.5);
    this._overlayText.x = CANVAS_W / 2;
    this._overlayText.y = CANVAS_H / 2;
    app.stage.addChild(this._overlayText);

    this._drawBackground();
  }

  // ── Private helpers ──────────────────────────────────────────────────────

  _drawBackground() {
    const g = this._g.bg;
    g.beginFill(CLR.BG);
    g.drawRect(0, 0, CANVAS_W, CANVAS_H);
    g.endFill();
    g.lineStyle(1, CLR.GRID_LINE, 1);
    for (let x = 0; x <= GRID_W; x++) {
      g.moveTo(x * CELL_SIZE, 0);
      g.lineTo(x * CELL_SIZE, CANVAS_H);
    }
    for (let y = 0; y <= GRID_H; y++) {
      g.moveTo(0, y * CELL_SIZE);
      g.lineTo(CANVAS_W, y * CELL_SIZE);
    }
  }

  _drawCell(gfx, x, y, color, radius = 3) {
    const pad = 2;
    gfx.beginFill(color);
    gfx.drawRoundedRect(
      x * CELL_SIZE + pad,
      y * CELL_SIZE + pad,
      CELL_SIZE - pad * 2,
      CELL_SIZE - pad * 2,
      radius
    );
    gfx.endFill();
  }

  // ── Public draw entry-point ──────────────────────────────────────────────

  /**
   * @param {{ snake: Snake|null, foods: Vector2[], walls: Vector2[], phase: string, score: number }} state
   */
  draw(state) {
    this._renderSnake(state.snake);
    this._renderFood(state.foods);
    this._renderWalls(state.walls);
    this._renderOverlay(state);
  }

  _renderSnake(snake) {
    const g = this._g.snake;
    g.clear();
    if (!snake) return;
    const len = snake.body.length;
    snake.body.forEach((cell, i) => {
      const isHead = (i === len - 1);
      // Slightly lighter segments toward the head for a gradient effect
      const ratio  = i / (len - 1);
      const color  = isHead ? CLR.HEAD : (ratio > 0.5 ? CLR.BODY_GLOW : CLR.BODY);
      this._drawCell(g, cell.x, cell.y, color, isHead ? 8 : 3);
    });
  }

  _renderFood(foods) {
    const g = this._g.food;
    g.clear();
    foods.forEach((f, i) => {
      this._drawCell(g, f.x, f.y, i === 0 ? CLR.FOOD : CLR.FOOD2, 12);
    });
  }

  _renderWalls(walls) {
    const g = this._g.walls;
    g.clear();
    walls.forEach(w => this._drawCell(g, w.x, w.y, CLR.WALL_CELL, 2));
  }

  _renderOverlay({ phase, score }) {
    const g = this._g.overlay;
    const t = this._overlayText;
    g.clear();

    if (phase === 'menu') {
      g.beginFill(CLR.OVERLAY_BG, 0.82);
      g.drawRect(0, 0, CANVAS_W, CANVAS_H);
      g.endFill();
      t.style.fontSize = 22;
      t.text    = 'S N A K E\nSelect a mode and press Play';
      t.visible = true;
    } else if (phase === 'gameover') {
      g.beginFill(CLR.OVERLAY_BG, 0.82);
      g.drawRect(0, 0, CANVAS_W, CANVAS_H);
      g.endFill();
      t.style.fontSize = 28;
      t.text    = `GAME OVER\nScore: ${score}`;
      t.visible = true;
    } else {
      t.visible = false;
    }
  }
}

// ─── GUI ─────────────────────────────────────────────────────────────────────

class GUI {
  /** @param {Game} game */
  constructor(game) {
    this.game     = game;
    this.$best    = document.getElementById('best-score');
    this.$current = document.getElementById('current-score');
    this.$btns    = document.getElementById('buttons-section');
    this.$radios  = document.querySelectorAll('input[name="mode"]');

    this.$radios.forEach(r => {
      r.addEventListener('change', () => {
        if (this.game.phase !== 'playing') this.game.mode = r.value;
      });
    });

    this.refresh();
  }

  /** Rebuild buttons and sync radio-disabled state with game phase. */
  refresh() {
    const { phase, scoreManager } = this.game;

    this.$best.textContent    = scoreManager.best;
    this.$current.textContent = scoreManager.current;

    this.$btns.innerHTML = '';
    if (phase === 'playing') {
      this._addButton('Menu', 'btn-menu', () => this.game.toMenu());
    } else {
      this._addButton('Play', 'btn-play', () => this.game.start());
      this._addButton('Exit', 'btn-exit', () => this.game.exit());
    }

    this.$radios.forEach(r => { r.disabled = (phase === 'playing'); });
  }

  updateScores() {
    const { scoreManager } = this.game;
    this.$best.textContent    = scoreManager.best;
    this.$current.textContent = scoreManager.current;
  }

  _addButton(label, cls, handler) {
    const btn     = document.createElement('button');
    btn.textContent = label;
    btn.className   = `btn ${cls}`;
    btn.onclick     = handler;
    this.$btns.appendChild(btn);
  }
}

// ─── Game ─────────────────────────────────────────────────────────────────────

class Game {
  constructor() {
    /** @type {'menu'|'playing'|'gameover'} */
    this.phase  = 'menu';
    this.mode   = MODES.CLASSIC;

    /** @type {Snake|null} */
    this.snake  = null;
    /** @type {Vector2[]} */
    this.foods  = [];
    /** @type {Vector2[]} */
    this.walls  = [];

    this._timer = null;
    this._ms    = INIT_INTERVAL;

    this.scoreManager = new ScoreManager();

    // ── Pixi setup ────────────────────────────────────────────────────
    const app = new PIXI.Application({
      width:           CANVAS_W,
      height:          CANVAS_H,
      backgroundColor: CLR.BG,
      antialias:       true,
      resolution:      window.devicePixelRatio || 1,
      autoDensity:     true,
    });
    document.getElementById('canvas-container').appendChild(app.view);

    this.renderer = new Renderer(app);
    this.gui      = new GUI(this);

    // ── Keyboard input ────────────────────────────────────────────────
    const keyMap = {
      ArrowUp:    DIR.UP,
      ArrowDown:  DIR.DOWN,
      ArrowLeft:  DIR.LEFT,
      ArrowRight: DIR.RIGHT,
    };
    document.addEventListener('keydown', e => {
      if (!this.snake) return;
      if (keyMap[e.key]) {
        this.snake.queueDir(keyMap[e.key]);
        e.preventDefault();
      }
    });

    this._draw();
  }

  // ── Public API ───────────────────────────────────────────────────────────

  /** Start (or restart) a game session. */
  start() {
    this.phase  = 'playing';
    this._ms    = INIT_INTERVAL;
    this.walls  = [];
    this.foods  = [];
    this.scoreManager.reset();

    this.snake = new Snake(Math.floor(GRID_W / 2), Math.floor(GRID_H / 2), INIT_LENGTH);

    this._spawnFood();
    if (this.mode === MODES.PORTAL) this._spawnFood(); // two foods for Portal

    this.gui.refresh();
    this._startLoop();
    this._draw();
  }

  /** Return to the main menu from any state. */
  toMenu() {
    this._stopLoop();
    this.phase = 'menu';
    this.snake = null;
    this.foods = [];
    this.walls = [];
    this.gui.refresh();
    this._draw();
  }

  exit() {
    window.close();
  }

  // ── Loop control ─────────────────────────────────────────────────────────

  _startLoop() {
    this._stopLoop();
    this._timer = setInterval(() => this._tick(), this._ms);
  }

  _stopLoop() {
    if (this._timer !== null) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  // ── Game tick ────────────────────────────────────────────────────────────

  _tick() {
    this._update();
    this._draw();
    this.gui.updateScores();
  }

  _update() {
    if (this.phase !== 'playing') return;

    const { snake, mode, walls } = this;
    let next = snake.peekNext();

    // ── 1. Boundary handling ──────────────────────────────────────────
    const oob = next.x < 0 || next.x >= GRID_W || next.y < 0 || next.y >= GRID_H;
    if (oob) {
      // Classic and Speed die at the border; all others wrap around
      if (mode === MODES.CLASSIC || mode === MODES.SPEED) {
        return this._gameOver();
      }
      next.x = ((next.x % GRID_W) + GRID_W) % GRID_W;
      next.y = ((next.y % GRID_H) + GRID_H) % GRID_H;
    }

    // ── 2. Placed-wall collision (Walls mode) ─────────────────────────
    if (mode === MODES.WALLS && walls.some(w => w.equals(next))) {
      return this._gameOver();
    }

    // ── 3. Self-collision (all modes except God) ──────────────────────
    if (mode !== MODES.GOD && snake.hitsBody(next)) {
      return this._gameOver();
    }

    // ── 4. Food interaction ───────────────────────────────────────────
    const fi  = this.foods.findIndex(f => f.equals(next));
    const ate = fi !== -1;

    if (ate && mode === MODES.PORTAL) {
      // ── Portal: teleport head to the OTHER food position ─────────────
      const otherIdx = fi === 0 ? 1 : 0;
      const other    = this.foods[otherIdx];

      if (other) {
        // Head appears at the portal exit; body follows gradually each tick
        snake.step(other.clone(), true);
      } else {
        // Edge case: only one food exists — treat as a normal eat
        snake.step(next, true);
      }

      // Respawn both portal foods
      this.foods = [];
      this._spawnFood();
      this._spawnFood();
      this.scoreManager.add();

    } else {
      // ── All other modes: normal step ──────────────────────────────────
      snake.step(next, ate);

      if (ate) {
        this.foods.splice(fi, 1);
        this.scoreManager.add();
        this._spawnFood();

        if (mode === MODES.WALLS) {
          this._spawnWall();
        } else if (mode === MODES.SPEED) {
          this._speedUp();
        }
      }
    }
  }

  _gameOver() {
    this._stopLoop();
    this.phase = 'gameover';
    this.gui.refresh();
    this._draw();
  }

  // ── Speed mode helper ────────────────────────────────────────────────────

  _speedUp() {
    this._ms = Math.max(MIN_INTERVAL, Math.floor(this._ms * 0.9));
    this._startLoop(); // restart timer with new interval
  }

  // ── Spawning helpers ─────────────────────────────────────────────────────

  _spawnFood() {
    const cell = this._randomEmptyCell();
    if (cell) this.foods.push(cell);
  }

  _spawnWall() {
    const cell = this._randomEmptyCell();
    if (cell) this.walls.push(cell);
  }

  /** Returns a Vector2 for a random cell not occupied by snake, food, or walls. */
  _randomEmptyCell() {
    const taken = new Set();
    this.snake?.body.forEach(c => taken.add(`${c.x},${c.y}`));
    this.foods.forEach(f    => taken.add(`${f.x},${f.y}`));
    this.walls.forEach(w    => taken.add(`${w.x},${w.y}`));

    const free = [];
    for (let x = 0; x < GRID_W; x++) {
      for (let y = 0; y < GRID_H; y++) {
        if (!taken.has(`${x},${y}`)) free.push(new Vector2(x, y));
      }
    }

    if (!free.length) return null;
    return free[Math.floor(Math.random() * free.length)];
  }

  // ── Rendering ────────────────────────────────────────────────────────────

  _draw() {
    this.renderer.draw({
      snake: this.snake,
      foods: this.foods,
      walls: this.walls,
      phase: this.phase,
      score: this.scoreManager.current,
    });
  }
}

// ─── Bootstrap ───────────────────────────────────────────────────────────────

window.addEventListener('load', () => { new Game(); });
