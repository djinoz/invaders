// The game itself, free of the DOM: advance it with update(dt, input), read its fields to draw
// it, and collect what happened (for sound and records) with takeEvents(). Coordinates are
// the cabinet's: a 224-pixel-wide playfield, y growing downwards.
import { BUNKER, CRAB, OCTOPUS, PLAYER, SQUID, UFO, type Sprite } from './sprites';

export const W = 224;
export const H = 240;
export const PLAYER_Y = 212;
export const GROUND_Y = 226;
export const BUNKER_Y = 188;
export const UFO_Y = 24;
export const START_LIVES = 3;
export const EXTRA_LIFE_AT = 1500;

const COLS = 11;
const ROWS: { sprites: Sprite[]; points: number }[] = [
  { sprites: SQUID, points: 30 },
  { sprites: CRAB, points: 20 },
  { sprites: CRAB, points: 20 },
  { sprites: OCTOPUS, points: 10 },
  { sprites: OCTOPUS, points: 10 },
];
const TOTAL = COLS * ROWS.length;
const UFO_POINTS = [50, 100, 150, 300];
const SUBSTEP = 1 / 240; // small enough that no shot passes through an 8-pixel invader

export interface Input {
  left: boolean;
  right: boolean;
  fast: boolean; // ↑ held
  slow: boolean; // ↓ held
  fire: boolean;
}

export type Phase = 'ready' | 'playing' | 'dying' | 'cleared' | 'over';

export type GameEvent =
  | { kind: 'shoot' }
  | { kind: 'kill' }
  | { kind: 'march'; note: number }
  | { kind: 'ufoStart' }
  | { kind: 'ufoStop' }
  | { kind: 'ufoKill'; points: number }
  | { kind: 'die' }
  | { kind: 'extraLife' }
  | { kind: 'waveCleared'; wave: number; score: number }
  | { kind: 'over'; score: number; wave: number; wavesCleared: number };

export interface Invader {
  row: number;
  col: number;
  alive: boolean;
}

export interface Bunker {
  x: number;
  bits: Uint8Array; // BUNKER.w × BUNKER.h, 1 = intact
}

export interface Flash {
  x: number;
  y: number;
  t: number; // seconds left on screen
  text?: string; // a mystery-ship score instead of an explosion
}

export const PLAYER_SPEED = { slow: 30, normal: 75, fast: 150 };

export class Game {
  phase: Phase = 'ready';
  score = 0;
  lives = START_LIVES;
  wave = 1;
  invaders: Invader[] = [];
  ox = 0; // formation origin: left edge of column 0's cell, top of row 0
  oy = 0;
  dir = 1;
  frame = 0; // the invaders' two-step walk
  playerX = W / 2;
  shot: { x: number; y: number } | null = null;
  bombs: { x: number; y: number }[] = [];
  bunkers: Bunker[] = [];
  ufo: { x: number; dir: number } | null = null;
  flashes: Flash[] = [];
  phaseTimer = 0;

  private events: GameEvent[] = [];
  private stepTimer = 0;
  private note = 0;
  private sinceNote = 1;
  private bombTimer = 1;
  private ufoTimer = 20;
  private extraGiven = false;

  constructor(private random: () => number = Math.random) {
    this.setUpWave();
  }

  start() {
    this.score = 0;
    this.lives = START_LIVES;
    this.wave = 1;
    this.extraGiven = false;
    this.playerX = W / 2;
    this.setUpWave();
    this.phase = 'playing';
  }

  takeEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  alive(): number {
    return this.invaders.reduce((n, i) => n + (i.alive ? 1 : 0), 0);
  }

  // Sprite box of an invader at the current formation position.
  box(inv: Invader) {
    const s = ROWS[inv.row]!.sprites[0]!;
    const left = this.ox + inv.col * 16 + 8 - Math.floor(s.w / 2);
    return { left, top: this.oy + inv.row * 16, w: s.w, h: s.h };
  }

  spriteOf(inv: Invader): Sprite {
    return ROWS[inv.row]!.sprites[this.frame]!;
  }

  // Seconds between formation steps: slow when full, frantic for the last few; faster each wave.
  stepInterval(): number {
    return (0.02 + 0.5 * (this.alive() / TOTAL)) * Math.max(0.6, 1 - 0.07 * (this.wave - 1));
  }

  update(dt: number, input: Input) {
    dt = Math.min(Math.max(dt, 0), 0.05);
    if (this.phase === 'dying' || this.phase === 'cleared') {
      this.tickFlashes(dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer > 0) return;
      if (this.phase === 'cleared') {
        this.wave += 1;
        this.setUpWave();
        this.phase = 'playing';
      } else if (this.lives > 0) {
        this.playerX = W / 2;
        this.phase = 'playing';
      } else {
        this.phase = 'over';
        this.emit({ kind: 'over', score: this.score, wave: this.wave, wavesCleared: this.wave - 1 });
      }
      return;
    }
    if (this.phase !== 'playing') return;
    for (let left = dt; left > 1e-9 && this.phase === 'playing'; left -= SUBSTEP) {
      this.substep(Math.min(SUBSTEP, left), input);
    }
  }

  private emit(e: GameEvent) {
    this.events.push(e);
  }

  private setUpWave() {
    this.invaders = [];
    for (let row = 0; row < ROWS.length; row++) {
      for (let col = 0; col < COLS; col++) this.invaders.push({ row, col, alive: true });
    }
    this.ox = 24;
    this.oy = 48 + 8 * Math.min(this.wave - 1, 5); // each wave starts a row lower
    this.dir = 1;
    this.frame = 0;
    this.stepTimer = this.stepInterval();
    this.shot = null;
    this.bombs = [];
    this.flashes = [];
    this.bombTimer = 1.5;
    this.ufoTimer = 20 + this.random() * 10;
    if (this.ufo) this.emit({ kind: 'ufoStop' });
    this.ufo = null;
    const gap = (W - 4 * BUNKER.w) / 5;
    this.bunkers = Array.from({ length: 4 }, (_, i) => {
      const bits = new Uint8Array(BUNKER.w * BUNKER.h);
      BUNKER.rows.forEach((r, y) => [...r].forEach((c, x) => (bits[y * BUNKER.w + x] = c === '#' ? 1 : 0)));
      return { x: Math.round(gap * (i + 1) + BUNKER.w * i), bits };
    });
  }

  private substep(h: number, input: Input) {
    this.sinceNote += h;
    const speed = input.fast ? PLAYER_SPEED.fast : input.slow ? PLAYER_SPEED.slow : PLAYER_SPEED.normal;
    const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.playerX = Math.min(W - 10, Math.max(10, this.playerX + move * speed * h));

    if (input.fire && !this.shot) {
      this.shot = { x: Math.round(this.playerX), y: PLAYER_Y - 4 };
      this.emit({ kind: 'shoot' });
    }
    this.moveShot(h);
    if (this.phase !== 'playing') return;
    if (this.moveBombs(h)) return;

    this.stepTimer -= h;
    if (this.stepTimer <= 0) {
      this.stepTimer += this.stepInterval();
      if (this.step()) return;
    }
    this.fireBombs(h);
    this.moveUfo(h);
    this.tickFlashes(h);
  }

  private moveShot(h: number) {
    const s = this.shot;
    if (!s) return;
    s.y -= 300 * h;
    if (s.y < 16) {
      this.shot = null;
      return;
    }
    if (this.ufo && s.x >= this.ufo.x && s.x < this.ufo.x + UFO.w && s.y < UFO_Y + UFO.h && s.y + 4 > UFO_Y) {
      const points = UFO_POINTS[Math.floor(this.random() * UFO_POINTS.length)]!;
      this.flashes.push({ x: this.ufo.x, y: UFO_Y, t: 1, text: String(points) });
      this.ufo = null;
      this.ufoTimer = 20 + this.random() * 10;
      this.shot = null;
      this.addScore(points);
      this.emit({ kind: 'ufoStop' });
      this.emit({ kind: 'ufoKill', points });
      return;
    }
    for (const inv of this.invaders) {
      if (!inv.alive) continue;
      const b = this.box(inv);
      if (s.x >= b.left && s.x < b.left + b.w && s.y < b.top + b.h && s.y + 4 > b.top) {
        inv.alive = false;
        this.shot = null;
        this.flashes.push({ x: b.left + b.w / 2, y: b.top, t: 0.25 });
        this.addScore(ROWS[inv.row]!.points);
        this.emit({ kind: 'kill' });
        if (this.alive() === 0) this.clearWave();
        return;
      }
    }
    for (let i = 0; i < this.bombs.length; i++) {
      const bomb = this.bombs[i]!;
      if (Math.abs(bomb.x + 1 - s.x) <= 1 && s.y < bomb.y + 7 && s.y + 4 > bomb.y) {
        this.bombs.splice(i, 1);
        this.shot = null;
        return;
      }
    }
    if (this.hitBunker(s.x, Math.floor(s.y))) this.shot = null;
  }

  // Returns true if a bomb hit the player.
  private moveBombs(h: number): boolean {
    const speed = Math.min(140, 85 + 8 * (this.wave - 1));
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i]!;
      b.y += speed * h;
      const tipY = Math.floor(b.y + 6);
      if (tipY >= GROUND_Y) {
        this.bombs.splice(i, 1);
      } else if (this.hitBunker(b.x, tipY) || this.hitBunker(b.x + 1, tipY)) {
        this.bombs.splice(i, 1);
      } else if (
        b.x + 2 > this.playerX - 6 &&
        b.x < this.playerX + 7 &&
        b.y + 7 > PLAYER_Y + 1 &&
        b.y < PLAYER_Y + PLAYER.h
      ) {
        this.die();
        return true;
      }
    }
    return false;
  }

  // One step of the formation; returns true if it reached the ground.
  private step(): boolean {
    const living = this.invaders.filter((i) => i.alive);
    if (!living.length) return false;
    const boxes = living.map((i) => this.box(i));
    const minLeft = Math.min(...boxes.map((b) => b.left));
    const maxRight = Math.max(...boxes.map((b) => b.left + b.w));
    if ((this.dir > 0 && maxRight + 2 > W - 4) || (this.dir < 0 && minLeft - 2 < 4)) {
      this.oy += 8;
      this.dir = -this.dir;
    } else {
      this.ox += 2 * this.dir;
    }
    this.frame ^= 1;
    // The four-note march keeps time with the formation, up to a tempo a speaker can still sound.
    if (this.sinceNote >= 0.09) {
      this.emit({ kind: 'march', note: this.note });
      this.note = (this.note + 1) % 4;
      this.sinceNote = 0;
    }
    for (const inv of living) {
      const b = this.box(inv);
      if (b.top + b.h >= PLAYER_Y) {
        this.lives = 0;
        this.die();
        return true;
      }
      if (b.top + b.h > BUNKER_Y) this.eraseBunkers(b.left, b.top, b.w, b.h);
    }
    return false;
  }

  private fireBombs(h: number) {
    this.bombTimer -= h;
    if (this.bombTimer > 0) return;
    this.bombTimer = (0.5 + this.random() * 0.9) / (1 + 0.12 * (this.wave - 1));
    if (this.bombs.length >= 3) return;
    const cols = [...new Set(this.invaders.filter((i) => i.alive).map((i) => i.col))];
    if (!cols.length) return;
    const centre = (c: number) => this.ox + c * 16 + 8;
    // Sometimes aimed (the column above the player), otherwise any column with invaders left.
    const col =
      this.random() < 0.4
        ? cols.reduce((a, c) => (Math.abs(centre(c) - this.playerX) < Math.abs(centre(a) - this.playerX) ? c : a))
        : cols[Math.floor(this.random() * cols.length)]!;
    const lowest = this.invaders.filter((i) => i.alive && i.col === col).reduce((a, i) => (i.row > a.row ? i : a));
    const b = this.box(lowest);
    this.bombs.push({ x: Math.round(b.left + b.w / 2) - 1, y: b.top + b.h });
  }

  private moveUfo(h: number) {
    if (this.ufo) {
      this.ufo.x += 45 * this.ufo.dir * h;
      if (this.ufo.x > W || this.ufo.x < -UFO.w) {
        this.ufo = null;
        this.ufoTimer = 20 + this.random() * 10;
        this.emit({ kind: 'ufoStop' });
      }
      return;
    }
    this.ufoTimer -= h;
    if (this.ufoTimer <= 0 && this.alive() >= 8) {
      const dir = this.random() < 0.5 ? 1 : -1;
      this.ufo = { x: dir > 0 ? -UFO.w : W, dir };
      this.emit({ kind: 'ufoStart' });
    }
  }

  private tickFlashes(h: number) {
    for (const f of this.flashes) f.t -= h;
    this.flashes = this.flashes.filter((f) => f.t > 0);
  }

  private addScore(points: number) {
    this.score += points;
    if (!this.extraGiven && this.score >= EXTRA_LIFE_AT) {
      this.extraGiven = true;
      this.lives += 1;
      this.emit({ kind: 'extraLife' });
    }
  }

  private die() {
    this.lives = Math.max(0, this.lives - 1);
    this.phase = 'dying';
    this.phaseTimer = 1.4;
    this.shot = null;
    this.bombs = [];
    if (this.ufo) {
      this.ufo = null;
      this.ufoTimer = 20 + this.random() * 10;
      this.emit({ kind: 'ufoStop' });
    }
    this.emit({ kind: 'die' });
  }

  private clearWave() {
    this.phase = 'cleared';
    this.phaseTimer = 1.5;
    this.bombs = [];
    if (this.ufo) {
      this.ufo = null;
      this.emit({ kind: 'ufoStop' });
    }
    this.emit({ kind: 'waveCleared', wave: this.wave, score: this.score });
  }

  // If (x, y) is an intact bunker pixel, blast a ragged hole around it and report the hit.
  private hitBunker(x: number, y: number): boolean {
    if (y < BUNKER_Y || y >= BUNKER_Y + BUNKER.h) return false;
    for (const b of this.bunkers) {
      const bx = Math.floor(x - b.x);
      const by = y - BUNKER_Y;
      if (bx < 0 || bx >= BUNKER.w || !b.bits[by * BUNKER.w + bx]) continue;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const px = bx + dx;
          const py = by + dy;
          if (px < 0 || px >= BUNKER.w || py < 0 || py >= BUNKER.h) continue;
          if (Math.abs(dx) + Math.abs(dy) <= 2 || this.random() < 0.45) b.bits[py * BUNKER.w + px] = 0;
        }
      }
      return true;
    }
    return false;
  }

  private eraseBunkers(left: number, top: number, w: number, h: number) {
    for (const b of this.bunkers) {
      for (let y = Math.max(top, BUNKER_Y); y < Math.min(top + h, BUNKER_Y + BUNKER.h); y++) {
        for (let x = Math.max(left, b.x); x < Math.min(left + w, b.x + BUNKER.w); x++) {
          b.bits[(y - BUNKER_Y) * BUNKER.w + (x - b.x)] = 0;
        }
      }
    }
  }
}
