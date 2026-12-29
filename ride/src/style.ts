// Every selector scoped under .fg-invaders. The shell styles bare <button>s as pills, so the
// ride's buttons start from browser defaults.
export const STYLE = `
/* As wide as fits with the whole playfield on screen below the shell's header. */
.fg-invaders{--green:#3fdf4f;--red:#ff4b3e;--white:#f4f4f4;display:block;max-width:max(300px,min(672px,calc((100dvh - 300px) * 0.933 + 24px)));margin:0 auto;padding:12px;border-radius:1rem;background:#05060a;color:var(--white);font:14px/1.4 ui-monospace,Menlo,Consolas,monospace;color-scheme:dark;text-align:left;user-select:none;-webkit-user-select:none}
.fg-invaders *{box-sizing:border-box}
.fg-invaders [hidden]{display:none!important}
.fg-invaders button{all:revert;font:inherit;cursor:pointer;touch-action:manipulation}
.fg-invaders button:focus-visible,.fg-invaders canvas:focus-visible{outline:2px solid var(--green);outline-offset:2px}
.fg-invaders .hud{display:flex;justify-content:space-between;gap:8px;margin-bottom:8px;letter-spacing:.08em}
.fg-invaders .hud div{display:flex;flex-direction:column;align-items:center}
.fg-invaders .hud span{font-size:.75rem;opacity:.8}
.fg-invaders .hud b{font-size:1.1rem;font-variant-numeric:tabular-nums}
.fg-invaders .screen{position:relative}
.fg-invaders canvas[data-ref="canvas"]{display:block;width:100%;height:auto;aspect-ratio:224/240;image-rendering:pixelated;background:#000;border-radius:6px}
.fg-invaders canvas:focus{outline:none}
.fg-invaders .overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;text-align:center;background:#000c;border-radius:6px}
.fg-invaders .overlay h2{margin:0;font-size:clamp(1.4rem,6vw,2.2rem);letter-spacing:.2em;color:var(--white)}
.fg-invaders .overlay p{margin:0;max-width:30em}
.fg-invaders .table{list-style:none;margin:4px 0;padding:0;display:grid;gap:6px}
.fg-invaders .table li{display:flex;align-items:center;gap:10px}
.fg-invaders .table span{display:inline-flex;justify-content:center;width:36px}
.fg-invaders .table canvas{image-rendering:pixelated}
.fg-invaders .play{padding:10px 28px;border:2px solid var(--green);border-radius:4px;background:transparent;color:var(--green);font-size:1.1rem;letter-spacing:.15em}
.fg-invaders .play:hover{background:var(--green);color:#000}
.fg-invaders .keys{font-size:.8rem;opacity:.75}
.fg-invaders .footer{display:flex;justify-content:space-between;align-items:center;margin-top:8px;color:var(--green)}
.fg-invaders .lives{display:flex;align-items:center;gap:8px}
.fg-invaders .lives span{display:inline-flex;gap:6px}
.fg-invaders .lives canvas{image-rendering:pixelated}
.fg-invaders .mute{padding:4px 10px;border:1px solid currentColor;border-radius:4px;background:transparent;color:var(--white);font-size:.8rem}
.fg-invaders .records{margin-top:14px;padding-top:10px;border-top:1px solid #26352a;color:#c8eacb;font-size:.85rem}
.fg-invaders .records h3{margin:8px 0 4px;color:var(--green);font-size:.8rem;letter-spacing:.12em}
.fg-invaders .records p{margin:4px 0;opacity:.8}
.fg-invaders .records ol{margin:4px 0 8px;padding-left:24px;display:grid;gap:2px}
.fg-invaders .records button{padding:5px 9px;border:1px solid var(--green);border-radius:4px;background:transparent;color:var(--green);font-size:.75rem}
.fg-invaders .records button:hover{background:var(--green);color:#000}
.fg-invaders .touch{display:none;grid-template-columns:1fr 1.4fr 1fr;gap:10px;margin-top:12px}
.fg-invaders .touch button{padding:18px 0;border:2px solid var(--green);border-radius:8px;background:#0d1a0f;color:var(--green);font-size:1.2rem;touch-action:none}
.fg-invaders .touch button:active{background:var(--green);color:#000}
@media (pointer:coarse){.fg-invaders .touch{display:grid}.fg-invaders .keys{display:none}}
`;
