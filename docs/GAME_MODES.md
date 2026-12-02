# Game modes

## Shared setup

**IMPLEMENTED** - The game board is divided into four quadrants, with team IDs:

| ID | Team | Zone |
|---:|---|---|
| 0 | Red Rockets | Top-left |
| 1 | Blue Bolts | Top-right |
| 2 | Green Giants | Bottom-left |
| 3 | Gold Griffins | Bottom-right |

`public/board.js` defines `zoneTeam()` and `zoneRect()`. With `ZONES` enabled (the
default), the server rejects actions crossing into another team zone. Bucket fill
must start in the player's zone and is clipped to it.

## Normal Battle

**IMPLEMENTED** - Normal Battle is free drawing on the shared board. The server
tracks pixel colour separately from team ownership. The score counts each pixel's
current owner, not whether its palette colour resembles that team's colour. A normal
drawing action claims changed pixels for its player team; an eraser clears the pixel
to the background and removes its ownership. Undo/redo update both the image and
ownership, subject to the rule that later players' pixels are not overwritten.

The server enforces a default 5-second drawing cooldown. Undo/redo have a separate
500 ms server-side spacing. The current toolset is Pen, Line, Smooth Line, DDA,
Circle, Polygon, Bucket and Eraser. DDA is only offered during a running House
Challenge; other tools and the filled-circle option are available as validated by
the current game state.

## Build a House Challenge

**IMPLEMENTED** - House Challenge runs as a global server-controlled timer and
evaluation, not a separate room or independently selected player mode. Before a
challenge starts, an authorized host selects `battle` or `house` and a duration. The
start routine calls `resetBattle()`, archiving the prior log and clearing the
shared board, scores and undo/redo history. House mode requires zones to be enabled.

`CHALLENGE_SECS` defaults to 300 seconds. A host-provided duration is rounded and
clamped from 5 to 3600 seconds. The server uses a monotonic timer, sends remaining
time to clients, broadcasts periodic time resynchronization, and rejects actions
after the challenge ends.

### Evaluation and result

The evaluator's configured total is 100 marks: 60 for house structure and 40 for
graphics algorithm demonstrations. The source defines marks for walls, roof, door,
windows, sun, DDA, Bresenham, midpoint circle, scan-line and flood fill. It derives
candidate shapes from active action geometry, checks coverage and dimensions, and
requires ownership in the evaluated team's zone. Undo/redo cause evaluation to be
recomputed from the current active history.

| Evaluation group | Credit in the source configuration |
|---|---:|
| Walls | 15 total (3.75 per credited side) |
| Roof | 15 |
| Door | 10 |
| Windows | 5 each, up to 10 |
| Sun | 10 |
| DDA | 10 |
| Bresenham | 10 |
| Midpoint circle | 10 |
| Scan-line fill | 5 |
| Flood fill | 5 |

The evaluator uses active actions attributable to the team and checks resulting
geometry/coverage; merely selecting a tool does not award marks. A qualifying
algorithm demonstration is tied to the algorithm/tool behavior the evaluator
recognizes.

The evaluator's configured checks include a frame with at least three wall sides;
a triangular roof aligned near the top of that frame; door/window rectangles within
configured size and placement tolerances; and a sufficiently large circle above and
outside the house for the sun. It recognizes algorithm demonstrations from qualifying
actions: a diagonal DDA or Line segment of at least 10 steps, a circle of radius at
least 3, a polygon with at least 20 interior pixels, or a flood fill of 20-1500
pixels satisfying the configured background and zone-edge checks. The relevant
thresholds and tolerances are in `lib/house-config.js`, and the detailed shape and
coverage checks are in `lib/house-evaluator.js`.

At timer completion the server freezes the result, determines all tied winning
teams, broadcasts `houseFinal`, and attempts to write a timestamped
`challenge-result-<time>.json` file in `DATA_DIR`. A write failure is logged and
reported in the protocol but does not prevent result announcement.

Evaluation itself is also guarded: if recalculation throws, the server logs the
failure and retains the last successfully computed marks. At challenge completion,
those last available marks are used if present; if no evaluation has ever succeeded,
the result has no scores, no result file is written, and clients still receive the
final event. This fallback is distinct from a result-file write failure, where
calculated scores are still announced and the result-save flag is false.

## What is not a mode-selection feature

**PARTIALLY IMPLEMENTED** - The UI can display and play both Normal Battle and
House Challenge, but players cannot independently choose a mode when joining. A
host starts one global challenge, and that start resets the one shared game for all
players. Separate modes, room-specific scores/history/timers, matchmaking and a
public lobby are **PLANNED**, not implemented.
