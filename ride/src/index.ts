// Fairground native plugin: a retro fixed-shooter in the style of the 1978 arcade game. The
// game (game.ts) knows nothing of the page; this file wires it to a canvas, the keyboard (← →
// move, hold ↑ for fast and ↓ for slow, Space fires), touch buttons and Web Audio, and keeps
// the player's records (high score, best wave) as the plugin snapshot. A game in progress is
// not saved: leaving the ride ends it.
import type { FairgroundPlugin, PluginSnapshot, ProgressSummary } from '@fairground/runtime';
import { Game, H, W, type Input } from './game';
import { manifest } from './manifest';
import { draw, drawSprite } from './render';
import { Sound } from './sound';
import { CRAB, OCTOPUS, PLAYER, SQUID, UFO, type Sprite } from './sprites';
import { STYLE } from './style';

export { manifest };

export interface InvadersState {
  highScore: number;
  bestWave: number; // highest wave reached
  mostCleared: number; // most waves cleared in one game
  games: number;
  muted: boolean;
  recentScores: ScoreRecord[];
}

export interface ScoreRecord {
  score: number;
  wave: number;
  playedAt: string;
}

// Clearing this many waves in one game completes the ride.
export const GOAL = 5;

const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);
const scoreRecord = (v: unknown): ScoreRecord | undefined => {
  const r = v as Partial<ScoreRecord> | null;
  if (!Number.isInteger(r?.score) || !Number.isInteger(r?.wave) || typeof r?.playedAt !== 'string') return undefined;
  return { score: Math.max(0, r.score!), wave: Math.max(1, r.wave!), playedAt: r.playedAt };
};

export function stateFrom(raw: unknown): InvadersState {
  const r = raw as Partial<InvadersState> | null;
  return {
    highScore: count(r?.highScore),
    bestWave: Math.max(1, count(r?.bestWave)),
    mostCleared: count(r?.mostCleared),
    games: count(r?.games),
    muted: r?.muted === true,
    recentScores: Array.isArray(r?.recentScores)
      ? r.recentScores.map(scoreRecord).filter((x): x is ScoreRecord => !!x).slice(0, 5)
      : [],
  };
}

export function progressOf(s: InvadersState): ProgressSummary {
  const done = Math.min(s.mostCleared, GOAL);
  return {
    status: s.games === 0 ? 'not-started' : done >= GOAL ? 'complete' : 'in-progress',
    percent: Math.round((done / GOAL) * 100),
    label: s.games === 0 ? 'Not played yet' : `High score ${s.highScore} · reached wave ${s.bestWave}`,
    completedUnits: done,
    totalUnits: GOAL,
  };
}

const pad = (n: number) => String(n).padStart(4, '0');

const TEMPLATE = `
<div class="hud">
  <div><span>SCORE</span><b data-ref="score">0000</b></div>
  <div><span>HI-SCORE</span><b data-ref="hi">0000</b></div>
  <div><span>WAVE</span><b data-ref="wave">1</b></div>
</div>
<div class="screen">
  <canvas data-ref="canvas" width="${W}" height="${H}" tabindex="0" aria-label="Playfield"></canvas>
  <div class="overlay" data-ref="overlay" aria-live="polite">
    <h2 data-ref="heading">INVADERS</h2>
    <p data-ref="message"></p>
    <ul class="table" data-ref="table"></ul>
    <button type="button" class="play" data-ref="play">PLAY</button>
    <p class="keys">← → move · hold ↑ fast · hold ↓ slow · SPACE fire<br>P pause · M sound</p>
  </div>
</div>
<div class="footer">
  <div class="lives"><b data-ref="lives">3</b><span data-ref="lifeIcons"></span></div>
  <button type="button" class="mute" data-ref="mute" aria-pressed="false">SOUND ON</button>
</div>
<div class="records" data-ref="records"></div>
<div class="touch" aria-hidden="true">
  <button type="button" data-hold="left">◀</button>
  <button type="button" data-hold="fire">FIRE</button>
  <button type="button" data-hold="right">▶</button>
</div>`;

function spriteCanvas(s: Sprite, colour: string, scale = 2): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = s.w;
  c.height = s.h;
  c.style.width = `${s.w * scale}px`;
  c.style.height = `${s.h * scale}px`;
  const g = c.getContext('2d');
  if (g) drawSprite(g, s, 0, 0, colour);
  return c;
}

const KEYS: Record<string, keyof Input> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'fast',
  ArrowDown: 'slow',
  Space: 'fire',
};

export const plugin: FairgroundPlugin = {
  manifest,

  create(ctx, initialSnapshot) {
    let state = stateFrom(initialSnapshot?.state);
    const game = new Game();
    const sound = new Sound();
    sound.setMuted(state.muted);
    const keys: Input = { left: false, right: false, fast: false, slow: false, fire: false };
    const touch: Input = { left: false, right: false, fast: false, slow: false, fire: false };
    let paused = false;
    let root: HTMLElement | undefined;
    const refs: Record<string, HTMLElement> = {};
    let shown = '';
    let leaderboard: Array<{ nickname: string; score: number; wave: number }> = [];
    let leaderboardLoading = false;
    let leaderboardError = '';

    const save = () => {
      ctx.progress.report(progressOf(state));
      ctx.storage.requestSave();
    };

    const record = (score: number, wave: number, cleared: number, finished: boolean) => {
      const playedAt = new Date().toISOString();
      state = {
        ...state,
        highScore: Math.max(state.highScore, score),
        bestWave: Math.max(state.bestWave, wave),
        mostCleared: Math.max(state.mostCleared, cleared),
        games: state.games + (finished ? 1 : 0),
        recentScores: finished ? [{ score, wave, playedAt }, ...state.recentScores].slice(0, 5) : state.recentScores,
      };
      save();
      if (finished) void submitScore(score, wave);
    };

    const renderRecords = () => {
      if (!root) return;
      const records = refs.records!;
      records.replaceChildren();
      const heading = document.createElement('h3');
      heading.textContent = 'LAST 5 SCORES';
      records.append(heading);
      if (state.recentScores.length === 0) {
        const empty = document.createElement('p');
        empty.textContent = ctx.user.kind === 'signed-in' ? 'No scores yet.' : 'Sign in to keep your scores.';
        records.append(empty);
      } else {
        const list = document.createElement('ol');
        for (const score of state.recentScores) {
          const item = document.createElement('li');
          item.textContent = `${score.score} · wave ${score.wave}`;
          list.append(item);
        }
        records.append(list);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = ctx.user.kind === 'signed-in' ? 'LEADERBOARD' : 'SIGN IN & SAVE SCORES';
      button.addEventListener('click', () => {
        if (ctx.user.kind !== 'signed-in') ctx.account.requestSignIn('Sign in to save scores and join the Invaders leaderboard.');
        else void loadLeaderboard(true);
      });
      records.append(button);
      if (leaderboardLoading) {
        const loading = document.createElement('p');
        loading.textContent = 'Loading leaderboard…';
        records.append(loading);
      } else if (leaderboardError) {
        const error = document.createElement('p');
        error.textContent = leaderboardError;
        records.append(error);
      } else if (leaderboard.length) {
        const title = document.createElement('h3');
        title.textContent = 'LEADERBOARD';
        records.append(title);
        const list = document.createElement('ol');
        for (const entry of leaderboard) {
          const item = document.createElement('li');
          item.textContent = `${entry.nickname} · ${entry.score} · wave ${entry.wave}`;
          list.append(item);
        }
        records.append(list);
      }
    };

    const loadLeaderboard = async (show = false) => {
      if (!ctx.functions) return;
      leaderboardLoading = true;
      leaderboardError = '';
      if (show) renderRecords();
      try {
        const result = await ctx.functions.call<{ entries: Array<{ nickname: string; score: number; wave: number }> }>('getLeaderboard', {});
        leaderboard = result.entries;
      } catch (error) {
        leaderboard = [];
        leaderboardError = error instanceof Error ? `Leaderboard unavailable: ${error.message}` : 'Leaderboard unavailable right now.';
      } finally {
        leaderboardLoading = false;
        renderRecords();
      }
    };

    const submitScore = async (score: number, wave: number) => {
      if (ctx.user.kind !== 'signed-in' || !ctx.functions) return;
      const nickname = (await ctx.account.nickname()) ?? (await ctx.account.requestNickname('Choose a nickname for the Invaders leaderboard.'));
      if (!nickname) return;
      try {
        await ctx.functions.call('submitScore', { score, wave });
        await loadLeaderboard();
      } catch {
        // The local Fairground snapshot remains authoritative if the network is unavailable.
      }
    };

    const renderOverlay = () => {
      if (!root) return;
      const over = game.phase === 'over';
      const visible = paused || game.phase === 'ready' || over;
      refs.overlay!.hidden = !visible;
      refs.heading!.textContent = paused ? 'PAUSED' : over ? 'GAME OVER' : 'INVADERS';
      refs.message!.textContent = paused
        ? 'Press P or Space to carry on.'
        : over
          ? `Score ${game.score} · wave ${game.wave}${game.score > 0 && game.score >= state.highScore ? ' · new high score!' : ''}`
          : 'Hold back the hordes. Bunkers soak up shots — theirs and yours.';
      refs.table!.hidden = paused || over;
      refs.play!.textContent = paused ? 'RESUME' : over ? 'PLAY AGAIN' : 'PLAY';
    };

    const renderHud = () => {
      if (!root) return;
      const key = [game.score, state.highScore, game.wave, game.lives, game.phase, paused, state.muted].join();
      if (key === shown) return;
      shown = key;
      refs.score!.textContent = pad(game.score);
      refs.hi!.textContent = pad(Math.max(state.highScore, game.score));
      refs.wave!.textContent = String(game.wave);
      const lives = game.phase === 'ready' || game.phase === 'over' ? 0 : game.lives;
      refs.lives!.textContent = lives ? String(lives) : '';
      refs.lifeIcons!.replaceChildren(...Array.from({ length: Math.max(0, lives - 1) }, () => spriteCanvas(PLAYER, '#3fdf4f', 1.5)));
      refs.mute!.textContent = state.muted ? 'SOUND OFF' : 'SOUND ON';
      refs.mute!.setAttribute('aria-pressed', String(state.muted));
      renderOverlay();
      renderRecords();
    };

    const setPaused = (p: boolean) => {
      if (p === paused || (p && game.phase !== 'playing' && game.phase !== 'dying' && game.phase !== 'cleared')) return;
      paused = p;
      if (game.ufo) sound.ufo(!p);
      if (p) Object.assign(keys, { left: false, right: false, fast: false, slow: false, fire: false });
      renderHud();
    };

    const play = () => {
      sound.unlock();
      if (paused) {
        setPaused(false);
      } else {
        game.start();
        ctx.analytics.track('game-started', {});
      }
      (refs.canvas as HTMLCanvasElement).focus({ preventScroll: true });
      renderHud();
    };

    const toggleMute = () => {
      state = { ...state, muted: !state.muted };
      sound.setMuted(state.muted);
      ctx.storage.requestSave();
      renderHud();
    };

    const handle = () => {
      for (const e of game.takeEvents()) {
        switch (e.kind) {
          case 'shoot':
            sound.shoot();
            break;
          case 'kill':
            sound.kill();
            break;
          case 'march':
            sound.march(e.note);
            break;
          case 'ufoStart':
            sound.ufo(true);
            break;
          case 'ufoStop':
            sound.ufo(false);
            break;
          case 'ufoKill':
            sound.ufoKill();
            break;
          case 'die':
            sound.die();
            break;
          case 'extraLife':
            sound.extraLife();
            break;
          case 'waveCleared':
            record(e.score, e.wave + 1, e.wave, false);
            break;
          case 'over':
            record(e.score, e.wave, e.wavesCleared, true);
            ctx.analytics.track('game-over', { score: e.score, wave: e.wave });
            break;
        }
      }
    };

    return {
      mount(container) {
        root = document.createElement('div');
        root.className = 'fg-invaders';
        const style = document.createElement('style');
        style.textContent = STYLE;
        root.innerHTML = TEMPLATE;
        root.prepend(style);
        root.querySelectorAll<HTMLElement>('[data-ref]').forEach((n) => (refs[n.dataset.ref!] = n));
        refs.table!.append(
          ...(
            [
              [UFO, '#ff4b3e', '= ? MYSTERY'],
              [SQUID[0]!, '#f4f4f4', '= 30 POINTS'],
              [CRAB[0]!, '#f4f4f4', '= 20 POINTS'],
              [OCTOPUS[0]!, '#f4f4f4', '= 10 POINTS'],
            ] as const
          ).map(([s, colour, text]) => {
            const li = document.createElement('li');
            const icon = document.createElement('span');
            icon.append(spriteCanvas(s, colour));
            li.append(icon, text);
            return li;
          }),
        );
        container.append(root);

        const canvas = refs.canvas as HTMLCanvasElement;
        const g = canvas.getContext('2d');
        refs.play!.addEventListener('click', play);
        refs.mute!.addEventListener('click', () => {
          sound.unlock();
          toggleMute();
          if (game.phase === 'playing') canvas.focus({ preventScroll: true });
        });
        // Touch buttons count as held while a finger is down.
        root.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach((b) => {
          const k = b.dataset.hold as keyof Input;
          const down = (e: Event) => {
            e.preventDefault();
            sound.unlock();
            if (game.phase === 'ready' || game.phase === 'over') play();
            touch[k] = true;
          };
          const up = () => (touch[k] = false);
          b.addEventListener('pointerdown', down);
          for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, up);
        });

        const active = () => !paused && (game.phase === 'playing' || game.phase === 'dying' || game.phase === 'cleared');
        // Keys typed into a form field, or Space/Enter on a focused button or link, are not ours.
        const notOurs = (e: KeyboardEvent) => {
          const t = e.target as HTMLElement | null;
          if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return true;
          return (e.code === 'Space' || e.code === 'Enter') && !!t?.closest?.('button, a');
        };
        const onDown = (e: KeyboardEvent) => {
          if (notOurs(e) || e.metaKey || e.ctrlKey || e.altKey) return;
          if (e.code === 'KeyM') {
            sound.unlock();
            toggleMute();
            return;
          }
          if (e.code === 'KeyP' || e.code === 'Escape') {
            if (paused) play();
            else if (active()) setPaused(true);
            return;
          }
          if (e.code === 'Space' && (paused || game.phase === 'ready' || game.phase === 'over')) {
            e.preventDefault();
            if (!e.repeat) play();
            return;
          }
          const k = KEYS[e.code];
          if (!k || !active()) return;
          e.preventDefault(); // no page scrolling mid-game
          sound.unlock();
          keys[k] = true;
        };
        const onUp = (e: KeyboardEvent) => {
          const k = KEYS[e.code];
          if (k) keys[k] = false;
        };
        const onBlur = () => setPaused(true);
        const onVisibility = () => document.hidden && setPaused(true);
        window.addEventListener('keydown', onDown);
        window.addEventListener('keyup', onUp);
        window.addEventListener('blur', onBlur);
        document.addEventListener('visibilitychange', onVisibility);

        const input: Input = { left: false, right: false, fast: false, slow: false, fire: false };
        let last = 0;
        let raf = 0;
        const frame = (t: number) => {
          raf = requestAnimationFrame(frame);
          const dt = last ? (t - last) / 1000 : 0;
          last = t;
          if (!paused) {
            for (const k of Object.keys(input) as (keyof Input)[]) input[k] = keys[k] || touch[k];
            game.update(dt, input);
            handle();
          }
          if (g) draw(g, game, t / 1000);
          renderHud();
        };
        raf = requestAnimationFrame(frame);

        ctx.progress.report(progressOf(state));
        void loadLeaderboard();
        renderHud();

        return () => {
          cancelAnimationFrame(raf);
          window.removeEventListener('keydown', onDown);
          window.removeEventListener('keyup', onUp);
          window.removeEventListener('blur', onBlur);
          document.removeEventListener('visibilitychange', onVisibility);
          sound.close();
          root?.remove();
          root = undefined;
        };
      },

      getSnapshot(): PluginSnapshot {
        return {
          schemaVersion: manifest.stateSchemaVersion,
          savedAt: new Date().toISOString(),
          state: { ...state },
          progress: progressOf(state),
        };
      },

      restore(snapshot) {
        state = stateFrom(snapshot.state);
        sound.setMuted(state.muted);
        shown = '';
        ctx.progress.report(progressOf(state));
        renderHud();
      },
    };
  },
};

export default plugin;
