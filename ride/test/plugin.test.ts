import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MemorySnapshotStore,
  PluginRegistry,
  launchExperience,
  startLeakProbe,
  type ExperienceSession,
} from '@fairground/runtime';
import invaders from '../src/index';

function setup(store = new MemorySnapshotStore()) {
  const registry = new PluginRegistry();
  registry.register({ manifest: invaders.manifest, load: async () => invaders });
  const container = document.createElement('div');
  document.body.append(container);
  const launch = () =>
    launchExperience({
      registry,
      store,
      pluginId: 'invaders',
      container,
      user: { kind: 'signed-in', uid: 'u1' },
      onExitRequested: () => {},
    });
  return { store, container, launch };
}

const $ = (c: HTMLElement, ref: string) => c.querySelector<HTMLElement>(`[data-ref="${ref}"]`)!;
const key = (type: 'keydown' | 'keyup', code: string, target: EventTarget = window) => {
  const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
};

describe('invaders plugin', () => {
  let session: ExperienceSession | undefined;
  beforeEach(() => {
    // jsdom has no canvas; the game runs without drawing.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(async () => {
    await session?.exit();
    session = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens on the title screen with the score table; nothing played yet', async () => {
    const { launch, container } = setup();
    session = await launch();
    expect($(container, 'overlay').hidden).toBe(false);
    expect($(container, 'heading').textContent).toBe('INVADERS');
    expect([...$(container, 'table').querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      '= ? MYSTERY',
      '= 30 POINTS',
      '= 20 POINTS',
      '= 10 POINTS',
    ]);
    expect(session.status().progress).toMatchObject({ status: 'not-started', label: 'Not played yet' });
  });

  it('Space starts a game; arrows and Space then belong to the game, not the page', async () => {
    const { launch, container } = setup();
    session = await launch();
    expect(key('keydown', 'ArrowDown').defaultPrevented).toBe(false); // the title screen still scrolls
    expect(key('keydown', 'Space').defaultPrevented).toBe(true);
    expect($(container, 'overlay').hidden).toBe(true);
    expect($(container, 'lives').textContent).toBe('3');
    for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']) {
      expect(key('keydown', code).defaultPrevented).toBe(true);
      key('keyup', code);
    }
  });

  it('the Play button starts a game too', async () => {
    const { launch, container } = setup();
    session = await launch();
    $(container, 'play').click();
    expect($(container, 'overlay').hidden).toBe(true);
    expect(document.activeElement).toBe($(container, 'canvas'));
  });

  it('Space on a focused button outside the ride is left alone', async () => {
    const { launch, container } = setup();
    session = await launch();
    const shell = document.createElement('button');
    document.body.append(shell);
    shell.focus();
    expect(key('keydown', 'Space', shell).defaultPrevented).toBe(false);
    expect($(container, 'heading').textContent).toBe('INVADERS');
    expect($(container, 'overlay').hidden).toBe(false);
  });

  it('P pauses and Space resumes; losing focus pauses', async () => {
    const { launch, container } = setup();
    session = await launch();
    key('keydown', 'Space');
    key('keyup', 'Space');
    key('keydown', 'KeyP');
    expect($(container, 'overlay').hidden).toBe(false);
    expect($(container, 'heading').textContent).toBe('PAUSED');
    key('keydown', 'Space');
    expect($(container, 'overlay').hidden).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect($(container, 'heading').textContent).toBe('PAUSED');
  });

  it('M mutes, and the choice is kept', async () => {
    const store = new MemorySnapshotStore();
    const { launch, container } = setup(store);
    session = await launch();
    key('keydown', 'KeyM');
    expect($(container, 'mute').textContent).toBe('SOUND OFF');
    expect($(container, 'mute').getAttribute('aria-pressed')).toBe('true');
    await session.exit();
    session = await setup(store).launch();
    expect(document.querySelector('[data-ref="mute"]')!.textContent).toBe('SOUND OFF');
  });

  it('a whole game, firing all the way: game over, and the high score and progress are saved', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const store = new MemorySnapshotStore();
    const { launch, container } = setup(store);
    session = await launch();
    key('keydown', 'Space');
    key('keydown', 'Space'); // held: keeps firing
    for (let i = 0; i < 600 && $(container, 'heading').textContent !== 'GAME OVER'; i++) vi.advanceTimersByTime(1000);
    expect($(container, 'heading').textContent).toBe('GAME OVER');
    expect($(container, 'play').textContent).toBe('PLAY AGAIN');
    const score = Number($(container, 'score').textContent);
    expect(score).toBeGreaterThan(0);
    expect($(container, 'hi').textContent).toBe(String(score).padStart(4, '0'));
    expect(session.status().progress).toMatchObject({ status: 'in-progress', label: `High score ${score} · reached wave 1` });
    await session.exit();
    session = undefined;
    expect((await store.load('invaders'))?.snapshot.state).toMatchObject({ highScore: score, games: 1 });
  });

  it('records restore in a new session', async () => {
    const store = new MemorySnapshotStore();
    await store.save(
      'invaders',
      invaders.manifest.version,
      {
        schemaVersion: 1,
        savedAt: new Date().toISOString(),
        state: { highScore: 2310, bestWave: 4, mostCleared: 3, games: 6, muted: false },
        progress: { status: 'in-progress', percent: 60, label: '', completedUnits: 3, totalUnits: 5 },
      },
      0,
    );
    const { launch, container } = setup(store);
    session = await launch();
    expect($(container, 'hi').textContent).toBe('2310');
    expect(session.status().progress).toMatchObject({ label: 'High score 2310 · reached wave 4', percent: 60 });
  });

  it('cleans up listeners, timers, styles and the animation loop on exit', async () => {
    const probe = startLeakProbe();
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    try {
      const { launch } = setup();
      const s = await launch();
      key('keydown', 'Space');
      await s.exit();
      expect(probe.report()).toEqual({ listeners: [], intervals: 0, globalStyles: 0 });
      expect(cancel).toHaveBeenCalled();
      expect(document.querySelector('.fg-invaders')).toBeNull();
    } finally {
      probe.dispose();
    }
  });
});
