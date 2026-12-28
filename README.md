# Invaders

A Fairground ride: a retro fixed-shooter in the style of the 1978 arcade game.

This repository owns the Invaders ride source. Fairground loads it as an external ride at:

- `https://fg.prismism.com/x/invaders`

## Development

The ride uses the Fairground runtime contract. From a checkout alongside the Fairground shell:

```bash
pnpm install
pnpm run ride:typecheck
pnpm run ride:test
```

The shell's `pnpm rides sync` command consumes the package exports `.` and `./manifest`.

Controls: left/right move, Up/Down adjust speed, Space fires, P pauses, and M toggles sound. Progress stores high score, best wave, and waves cleared through the Fairground snapshot contract; an active game is not persisted.
