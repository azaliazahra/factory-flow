# Factory Flow

**Connect the Process, Complete the Production!**

Factory Flow is a single-player, browser-based pipe-connection puzzle game. Rotate pipe tiles to carry raw ingredients from the Start crate, through every machine in the correct order, and into the Finish product box — without leaving a single leak.

Built with **vanilla HTML, CSS and JavaScript**. No frameworks, no build step, no backend, no external assets.

---

## Run the game

### Option 1 — double-click

Open `index.html` directly in a modern browser. All scripts are classic scripts, so the game works from the filesystem.

### Option 2 — tiny local server (recommended)

A local server gives the most reliable `localStorage` behaviour across browsers:

```powershell
cd factory-flow
python -m http.server 8000
```

Then open <http://localhost:8000>.

---

## How to play

1. **Rotate pipes** — click or tap a pipe to turn it 90° clockwise. With a keyboard, focus a pipe and press **Enter** or **Space**.
2. **Connect Start to Finish** — the raw-material crate must reach the product box.
3. **Visit machines in order** — machine badges show the required order (`1 → 2 → 3`). Machines are fixed and cannot be rotated.
4. **Seal every port** — every open pipe end must meet another open end. A pipe that points at an empty, blocked or mismatched tile is a **leak**.
5. **Start Production** — validate the line. If it is correct, the factory runs and the level is scored.

T- and cross-pieces have extra ports, so they need a **closed circulation loop** around the main route. Introducing loops is intentional; it is what makes strict no-leak validation interesting.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `Enter` / `Space` | Rotate the focused pipe |
| `R` | Reset the current line |
| `H` | Use a hint |
| `P` | Start Production |
| `Esc` | Close the open dialog |

---

## Levels

| # | Line | Grid | Machines (in order) | New mechanic | Par | Move limit |
|---|---|---|---|---|---|---|
| 1 | First Production | 5×5 | — | Rotation, basic route | 4 | — |
| 2 | Fruit Juice Factory | 6×6 | Juicer | Machine checkpoint | 10 | — |
| 3 | Multiple Machines | 7×7 | Washer → Filler | Ordered machines | 11 | — |
| 4 | Broken Conveyor | 7×7 | Grinder → Packer | Blocked tiles, first T-loop | 13 | — |
| 5 | Limited Moves | 7×7 | Blender → Bottler | Move limit | 17 | 23 |
| 6 | Master Factory | 8×8 | Mixer → Cooker → Packer | Cross junction, loops, limits | 18 | 24 |

Every level starts scrambled and is guaranteed solvable. The automated suite verifies canonical solutions, machine order, zero leaks, exact par, and that no level starts already solved.

Completing a line unlocks the next one. Stars and best scores are kept per line, and the best result never decreases.

---

## Scoring and stars

```
efficiencyBonus = clamp(50 - 5 × max(0, moves - par), 0, 50)
hintPenalty     = 10 × hints
score           = max(0, 100 + efficiencyBonus - hintPenalty)
```

| Result | Stars |
|---|---|
| 0 hints and moves ≤ par + 2 | ★★★ |
| ≤ 1 hint and moves ≤ par + 8 | ★★☆ |
| Anything else | ★☆☆ |

A hint highlights one misplaced pipe and shows how many clockwise clicks it needs. It costs 10 points but does **not** count as a move.

When a level has a move limit, rotation locks at the limit. You can still press **Start Production** to check the final state: a valid line wins, an invalid line shows the out-of-moves dialog with **Retry** and **Level Select**.

---

## Project structure

```
factory-flow/
├── index.html               # menu, level select, game screen, modals
├── tests.html               # opens the automated validation suite
├── README.md
├── css/
│   ├── variables.css        # palette, radii, shadows, type
│   ├── styles.css           # components, board, tiles, modals, animation
│   └── responsive.css       # breakpoints and mobile layout
├── js/
│   ├── levels.js            # six level definitions and canonical masks
│   ├── puzzle.js            # rotation, leaks, ordered BFS, hints (pure logic)
│   ├── scoring.js           # score and star rules
│   ├── storage.js           # versioned LocalStorage save + fallback
│   ├── game.js              # GameSession state machine
│   ├── audio.js             # optional WebAudio clicks and chimes
│   ├── ui.js                # DOM rendering, SVG pipes, modals, effects
│   └── main.js              # boot, routing, event wiring
└── tests/
    └── validate-levels.js   # 93 assertions across levels, rules and storage
```

Script load order is `levels → puzzle → scoring → storage → game → audio → ui → main`. There are no ES modules, which keeps `index.html` usable via `file://`.

---

## Data model

Directions are bit flags:

```js
const N = 1, E = 2, S = 4, W = 8;
```

A tile's connections are a 4-bit mask. Clockwise rotation is:

```js
function rotateMask(mask, steps) {
  steps = ((steps % 4) + 4) % 4;
  return steps === 0 ? mask : ((mask << steps) | (mask >> (4 - steps))) & 15;
}
```

Pipe base masks: straight `N|S = 5`, elbow `N|E = 3`, tee `N|E|S = 7`, cross `15`. Every pipe stores its canonical `solutionMask`, a `scrambleClicks` count, and a computed initial rotation. Par is the sum of clockwise clicks needed to return every pipe to its solution orientation.

### Validation

1. **Leak check** — scan every non-empty tile and every open port. The neighbouring tile must exist and contain the opposite port. Anything else is a leak.
2. **Ordered flow search** — BFS over `(row, column, machineMask)`. A machine can only be entered if it is the next one required and has not been visited. Re-entering a machine is rejected.
3. **Success** — Finish reached with every machine visited.
4. **Diagnostics** — returns a reason (`leak`, `disconnected`, `missingMachine`, `wrongOrder`, `success`), the leaking ports, and the winning path for the production animation.

The state space is tiny (at most `rows × cols × 2^machines`), so validation is instant and cycle-safe.

---

## LocalStorage

Key: `factoryFlow.save.v1`

```js
{
  version: 1,
  levels: {
    "1": { unlocked: true, completed: true, stars: 3, bestScore: 150, bestMoves: 4 },
    "2": { unlocked: true, completed: false, stars: 0, bestScore: 0, bestMoves: null }
  },
  settings: { sound: true, reducedMotion: false },
  lastLevel: 2
}
```

- Line 1 is always unlocked; completing a line unlocks and recommends the next one.
- Best stars and best score use `Math.max`; best moves uses `Math.min`.
- Saves are written after a win, a level start, or a settings change — not on every rotation.
- Malformed JSON is caught and replaced with defaults.
- If LocalStorage is blocked, the game falls back to memory and shows a notice instead of breaking.
- **Reset progress** in Settings clears stars, scores, unlocks and preferences after a confirmation dialog.

---

## Automated validation

Open `tests.html` in a browser (or serve it locally). The page runs **93 assertions** and writes results to the page and the developer console. All must pass.

The suite verifies:

- rotation restores every mask after four turns;
- score table, score floor, and star thresholds;
- no overlapping or out-of-bounds level cells;
- machine order is `1..N` and move limits are at least par;
- every canonical solution has zero leaks and reaches Finish in machine order;
- every pipe belongs to the solved network;
- a hint-driven solve succeeds using exactly par rotations;
- no level starts already solved;
- storage defaults, completion, unlocking, best-result merging and settings.

Expected output:

```
93 passed, 0 failed, 93 total
```

No Node.js installation is required; the suite runs entirely in the browser.

---

## Manual QA checklist

- Play every line using only clicks, then using only the keyboard.
- Use Hint, Reset, and Start Production on each line.
- Reach the move limit on lines 5 and 6; confirm the lock, failure dialog and Retry.
- Confirm wrong machine order and leaks produce clear feedback.
- Reload and confirm stars, best scores, unlocks and settings persist.
- Try 360 px, 768 px and 1440 px widths (or browser device emulation).
- Enable **Reduced motion** and confirm shakes, confetti and flow animation are suppressed.
- Check Chrome, Edge, Firefox and Safari if available.
- Open `index.html` directly (no server) and confirm the game still runs.

---

## Known limitations / stretch goals

- Background music and achievements are not included; sound effects are optional and generated with WebAudio.
- LocalStorage is per browser and per profile; clearing site data removes progress.
- The preview built into some editors wraps `file://` pages in an isolated origin, so save data can appear to reset after reloading from that preview. Normal browser launches and the local-server option do not have this issue.
- Levels are intentionally hand-authored; the validator is the safety net for future level changes.

---

## Credits

Designed and built as a small, dependency-free browser game. All art is inline SVG/CSS and emoji; all sound is synthesized at runtime.
