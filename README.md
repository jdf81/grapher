# Surface — 3D Formula Plotter

A PWA that plots `z = f(x, y)` surfaces in interactive 3D. Each surface has its own formula, x-range, y-range, color, opacity, and resolution. Multiple surfaces render together in the same scene. Fully iOS-compatible, installable to the Home Screen, works offline after first load.

## Running it

PWAs need to be served over HTTP(S) — opening `index.html` directly with `file://` will fail (modules and service workers require a real origin).

**Quick local test:**

```bash
cd surface
python3 -m http.server 8000
# open http://localhost:8000 in Chrome / Safari
```

To install as a PWA on iOS:

1. Host on any HTTPS static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, your own server, etc.).
2. Open the hosted URL in Safari on iPhone/iPad.
3. Tap the Share button → **Add to Home Screen**.
4. Launches as a standalone app. Works offline after first run.

## Formula syntax

- Variables: `x`, `y`
- Operators: `+ - * / % ^` (or `**`) — `^` is right-associative
- Constants: `pi`, `e`, `tau`, `phi`
- Functions: `sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh sqrt cbrt exp log ln log10 log2 abs sign floor ceil round trunc pow min max hypot mod`
- You can write `z = ...` or `f(x,y) = ...` — the prefix is stripped automatically.
- Implicit multiplication is NOT supported. Write `2*x`, not `2x`.

Examples (built into the Examples menu):

| Surface         | Formula                                |
| --------------- | -------------------------------------- |
| Saddle          | `x^2 - y^2`                            |
| Ripples         | `sin(sqrt(x^2 + y^2) * 2)`             |
| Egg crate       | `sin(x) * cos(y)`                      |
| Gaussian        | `exp(-(x^2 + y^2) / 2)`                |
| Monkey saddle   | `x^3 - 3*x*y^2`                        |
| Sombrero        | `sin(sqrt(x^2 + y^2)) / sqrt(x^2 + y^2 + 0.01)` |

## Controls

- **Drag** to orbit · **pinch** to zoom · **two-finger drag** to pan (iOS) / right-drag (desktop).
- Top-right buttons: Examples menu, Reset view, panel toggle (mobile).
- Per-surface card: name, formula, x/y ranges, color picker + palette, opacity, mesh resolution, visibility toggle, delete.
- View options: Axes / Grid / Wireframe.

## Files

```
index.html                # app shell
app.css                   # styles
app.js                    # state + UI
formula.js                # safe math expression compiler
plot.js                   # Three.js scene + surface builder
sw.js                     # service worker (offline cache)
manifest.webmanifest      # PWA manifest
icons/                    # PWA icons (180, 192, 256, 384, 512, 1024)
```

State (your surface definitions and view options) is persisted in `localStorage`.

## Notes on iOS PWA quirks

- The viewport uses `viewport-fit=cover` and the layout honors `env(safe-area-inset-*)` so it looks right on notched/Dynamic-Island devices.
- `user-scalable=no` prevents double-tap zoom from interfering with orbit gestures.
- The status bar is `black-translucent` so the canvas fills the screen.
- Service worker pre-caches Three.js from a CDN on first online visit; after that the app runs fully offline.
