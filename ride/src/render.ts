// Draws a Game onto a 224×240 canvas, coloured like the cabinet's gel overlay: a red band for
// the mystery ship, white in the middle, green over the bunkers and the player.
import { BUNKER_Y, GROUND_Y, H, PLAYER_Y, UFO_Y, W, type Game } from './game';
import { BOOM, BUNKER, PLAYER, PLAYER_HIT, SHOT, UFO, type Sprite } from './sprites';

const RED = '#ff4b3e';
const WHITE = '#f4f4f4';
const GREEN = '#3fdf4f';

// Each sprite drawn as horizontal runs of lit pixels, worked out once.
const runs = new Map<Sprite, [number, number, number][]>();
function runsOf(s: Sprite) {
  let r = runs.get(s);
  if (!r) {
    r = [];
    s.rows.forEach((row, y) => {
      for (const m of row.matchAll(/#+/g)) r!.push([m.index!, y, m[0].length]);
    });
    runs.set(s, r);
  }
  return r;
}

export function drawSprite(g: CanvasRenderingContext2D, s: Sprite, x: number, y: number, colour: string) {
  g.fillStyle = colour;
  for (const [dx, dy, len] of runsOf(s)) g.fillRect(Math.round(x) + dx, Math.round(y) + dy, len, 1);
}

export function draw(g: CanvasRenderingContext2D, game: Game, time: number) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);

  if (game.ufo) drawSprite(g, UFO, game.ufo.x, UFO_Y, RED);
  for (const inv of game.invaders) {
    if (!inv.alive) continue;
    const b = game.box(inv);
    drawSprite(g, game.spriteOf(inv), b.left, b.top, b.top + b.h > BUNKER_Y ? GREEN : WHITE);
  }

  g.fillStyle = GREEN;
  for (const b of game.bunkers) {
    for (let y = 0; y < BUNKER.h; y++) {
      for (let x = 0; x < BUNKER.w; x++) if (b.bits[y * BUNKER.w + x]) g.fillRect(b.x + x, BUNKER_Y + y, 1, 1);
    }
  }

  if (game.phase === 'dying') {
    drawSprite(g, PLAYER_HIT[Math.floor(time * 10) % 2]!, game.playerX - 6, PLAYER_Y, GREEN);
  } else if (game.phase !== 'over' && game.phase !== 'ready') {
    drawSprite(g, PLAYER, game.playerX - 6, PLAYER_Y, GREEN);
  }

  if (game.shot) {
    g.fillStyle = game.shot.y > BUNKER_Y - 8 ? GREEN : WHITE;
    g.fillRect(game.shot.x, Math.round(game.shot.y), 1, 4);
  }
  for (const b of game.bombs) drawSprite(g, SHOT[Math.floor(b.y / 4) % 2]!, b.x, b.y, b.y > BUNKER_Y - 8 ? GREEN : WHITE);

  g.font = '8px ui-monospace, Menlo, monospace';
  g.textBaseline = 'top';
  for (const f of game.flashes) {
    if (f.text) {
      g.fillStyle = RED;
      g.fillText(f.text, f.x + 1, f.y);
    } else {
      drawSprite(g, BOOM, f.x - Math.floor(BOOM.w / 2), f.y, f.y > BUNKER_Y - 8 ? GREEN : WHITE);
    }
  }

  g.fillStyle = GREEN;
  g.fillRect(0, GROUND_Y, W, 1);
}
