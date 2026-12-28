import { describe, expect, it } from 'vitest';
import { BUNKER_Y, EXTRA_LIFE_AT, Game, PLAYER_SPEED, PLAYER_Y, UFO_Y, type GameEvent, type Input } from '../src/game';

// Seeded so every run plays the same game.
function seeded(seed = 7) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const idle: Input = { left: false, right: false, fast: false, slow: false, fire: false };
const hold = (over: Partial<Input>): Input => ({ ...idle, ...over });

// Runs the game in 1/60 s frames, collecting events, until `until` holds or `seconds` pass.
function run(game: Game, seconds: number, input: Input = idle, until?: (e: GameEvent[]) => boolean) {
  const events: GameEvent[] = [];
  for (let f = 0; f < Math.round(seconds * 60); f++) {
    game.update(1 / 60, input);
    events.push(...game.takeEvents());
    if (until?.(events)) break;
  }
  return events;
}

const started = () => {
  const g = new Game(seeded());
  g.start();
  return g;
};
const bunkerPixels = (g: Game) => g.bunkers.reduce((n, b) => n + b.bits.reduce((a, x) => a + x, 0), 0);

describe('invaders game', () => {
  it('starts with five rows of eleven invaders, four bunkers and three lives', () => {
    const g = started();
    expect(g.phase).toBe('playing');
    expect(g.alive()).toBe(55);
    expect(g.bunkers).toHaveLength(4);
    expect(g.lives).toBe(3);
    expect(g.score).toBe(0);
  });

  it('← → move the cannon; holding ↑ doubles its speed and ↓ slows it', () => {
    for (const [over, speed] of [
      [{}, PLAYER_SPEED.normal],
      [{ fast: true }, PLAYER_SPEED.fast],
      [{ slow: true }, PLAYER_SPEED.slow],
    ] as const) {
      const g = started();
      run(g, 0.5, hold({ right: true, ...over }));
      expect(g.playerX - 112).toBeCloseTo(speed / 2, 0);
      const before = g.playerX;
      run(g, 0.25, hold({ left: true, ...over }));
      expect(before - g.playerX).toBeCloseTo(speed / 4, 0);
    }
    expect(PLAYER_SPEED.fast).toBeGreaterThan(PLAYER_SPEED.normal);
    expect(PLAYER_SPEED.slow).toBeLessThan(PLAYER_SPEED.normal);
  });

  it('the cannon stays on screen', () => {
    const g = started();
    run(g, 3, hold({ left: true, fast: true }));
    expect(g.playerX).toBe(10);
  });

  it('Space fires one shot at a time', () => {
    const g = started();
    const events = run(g, 0.1, hold({ fire: true }));
    expect(events.filter((e) => e.kind === 'shoot')).toHaveLength(1);
    expect(g.shot).not.toBeNull();
  });

  it('a shot through the gap between bunkers hits the bottom-row invader: 10 points', () => {
    const g = started(); // the cannon starts under column 5, between bunkers two and three
    const events = run(g, 1, hold({ fire: true }), (e) => e.some((x) => x.kind === 'kill'));
    expect(events.some((e) => e.kind === 'kill')).toBe(true);
    expect(g.score).toBe(10);
    expect(g.alive()).toBe(54);
    expect(g.invaders.find((i) => !i.alive)).toMatchObject({ row: 4, col: 5 });
  });

  it('bunkers absorb shots and wear away', () => {
    const g = started();
    g.playerX = g.bunkers[1]!.x + 11;
    const before = bunkerPixels(g);
    const events = run(g, 0.4, hold({ fire: true }), (e) => e.some((x) => x.kind === 'shoot') && !g.shot);
    expect(events.some((e) => e.kind === 'kill')).toBe(false);
    expect(bunkerPixels(g)).toBeLessThan(before);
  });

  it('the hordes step sideways to the four-note march, then drop a row at the edge', () => {
    const g = started();
    const x0 = g.ox;
    const y0 = g.oy;
    const notes = run(g, 3).flatMap((e) => (e.kind === 'march' ? [e.note] : []));
    expect(notes.slice(0, 5)).toEqual([0, 1, 2, 3, 0]);
    expect(g.ox).toBeGreaterThan(x0);
    expect(g.oy).toBe(y0);
    g.ox = 46; // the formation's right edge against the screen's
    run(g, 1);
    expect(g.oy).toBe(y0 + 8);
    expect(g.dir).toBe(-1);
  });

  it('the march speeds up as invaders fall', () => {
    const g = started();
    const full = g.stepInterval();
    g.invaders.slice(0, 50).forEach((i) => (i.alive = false));
    expect(g.stepInterval()).toBeLessThan(full / 4);
  });

  it('a bomb costs a life; the cannon returns after a pause', () => {
    const g = started();
    g.bombs.push({ x: Math.round(g.playerX), y: PLAYER_Y - 8 });
    const events = run(g, 0.2);
    expect(events.some((e) => e.kind === 'die')).toBe(true);
    expect(g.lives).toBe(2);
    expect(g.phase).toBe('dying');
    run(g, 1.5);
    expect(g.phase).toBe('playing');
  });

  it('losing the last life ends the game with the score', () => {
    const g = started();
    g.lives = 1;
    g.score = 120;
    g.bombs.push({ x: Math.round(g.playerX), y: PLAYER_Y - 8 });
    const events = run(g, 2);
    expect(g.phase).toBe('over');
    expect(events.find((e) => e.kind === 'over')).toEqual({ kind: 'over', score: 120, wave: 1, wavesCleared: 0 });
  });

  it('if the hordes reach the ground the game is over at once', () => {
    const g = started();
    g.oy = PLAYER_Y - 4 * 16 - 8 - 1; // bottom row one pixel above the cannon
    g.ox = 46;
    run(g, 3);
    expect(g.lives).toBe(0);
    expect(g.phase).toBe('over');
  });

  it('invaders that reach the bunkers eat through them', () => {
    const g = started();
    g.oy = BUNKER_Y - 4 * 16 - 2;
    const before = bunkerPixels(g);
    g.ox = 46;
    run(g, 1);
    expect(bunkerPixels(g)).toBeLessThan(before);
  });

  it('clearing a wave brings the next one, a row lower and faster', () => {
    const g = started();
    const firstInterval = g.stepInterval();
    const firstTop = g.oy;
    g.invaders.slice(1).forEach((i) => (i.alive = false));
    g.invaders[0]!.alive = true;
    const last = g.box(g.invaders[0]!);
    g.shot = { x: last.left + 3, y: last.top + 10 };
    const events = run(g, 0.2, idle, (e) => e.some((x) => x.kind === 'waveCleared'));
    expect(events.find((e) => e.kind === 'waveCleared')).toMatchObject({ wave: 1, score: 30 });
    expect(g.phase).toBe('cleared');
    run(g, 2);
    expect(g.phase).toBe('playing');
    expect(g.wave).toBe(2);
    expect(g.alive()).toBe(55);
    expect(g.oy).toBe(firstTop + 8);
    expect(g.stepInterval()).toBeLessThan(firstInterval);
  });

  it(`an extra life at ${EXTRA_LIFE_AT} points, once`, () => {
    const g = started();
    g.score = EXTRA_LIFE_AT - 10;
    const events = run(g, 1, hold({ fire: true }), (e) => e.some((x) => x.kind === 'kill'));
    expect(events.some((e) => e.kind === 'extraLife')).toBe(true);
    expect(g.lives).toBe(4);
  });

  it('the mystery ship crosses with its siren, and shooting it scores a bonus', () => {
    const g = started();
    (g as unknown as { ufoTimer: number }).ufoTimer = 0;
    const events = run(g, 0.05);
    expect(events.some((e) => e.kind === 'ufoStart')).toBe(true);
    // Put the ship right above a shot in flight.
    g.ufo!.x = 100;
    g.shot = { x: 105, y: UFO_Y + 10 };
    const hit = run(g, 0.2);
    const kill = hit.find((e) => e.kind === 'ufoKill');
    expect(kill && kill.kind === 'ufoKill' && [50, 100, 150, 300].includes(kill.points)).toBe(true);
    expect(hit.some((e) => e.kind === 'ufoStop')).toBe(true);
    expect(g.ufo).toBeNull();
  });
});
