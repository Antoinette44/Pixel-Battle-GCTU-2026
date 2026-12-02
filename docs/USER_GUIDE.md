# Player guide

This guide covers the controls verified in the current browser UI. The game has one
shared board; it does not offer a room browser or a player-selected mode at join.

## Join

1. Open the game page.
2. Follow the welcome and rules screens.
3. Enter a display name and choose Red Rockets, Blue Bolts, Green Giants or Gold
   Griffins.
4. Confirm the selected team and press **Start**.

Returning browsers may restore the locally stored player identity and team. The
server may require a fresh join if the session is no longer available.

## Canvas and teams

The board is divided into four team zones. With the default zone setting, draw within
your own quadrant. The score is based on pixels currently owned by a team, not the
pixel's displayed colour. Your team can draw with any palette colour. Replacing a
pixel changes its owner; erasing clears both its colour and ownership.

## Drawing

Select a tool in the side panel, choose a palette colour and click/tap the canvas to
set points. The preview shows the pixels that would change. Pen clicks/taps place a
pixel; dragging with a touch or pen input draws a connected stroke. A mouse drag
pans the board instead. Eraser drag draws a stroke. Press **Place** or **Enter** to
submit a completed action. The server validates the action and enforces a default
five-second drawing cooldown.

Tools shown by the UI:

- **Pen** - click/tap for a one-pixel preview; with touch or pen input, drag for a
  connected-stroke preview. Mouse dragging pans rather than drawing a Pen stroke.
- **Line** - choose start and end.
- **Smooth Line** - choose start and end for Xiaolin Wu anti-aliasing, quantized to
  palette colours.
- **Circle** - choose centre and rim; **Filled disc** toggles filling.
- **Polygon** - add 3-8 vertices; the polygon is scan-line filled.
- **Bucket** - tap a connected region; fills are size-limited and respect team zones.
- **Eraser** - tap or drag with a five-pixel circular brush.
- **DDA** - choose start and end. This tool is available only during a running
  House Challenge.

The palette includes 16 designed colours and four team colours (20 total). The
selected colour's HSB, RGB and HEX values are shown below it.

## Undo and redo

Use the **Undo** and **Redo** buttons, or `Ctrl+Z`, `Ctrl+Shift+Z` and `Ctrl+Y`.
You can undo your own eligible actions. Undo does not overwrite pixels that someone
else has painted over. Server-side limits apply.

Keyboard shortcuts, when focus is not in an input, select or text area:

| Key | Action |
|---|---|
| `1`-`5` | Pen, Line, Circle, Polygon, Bucket, respectively. |
| `6` | DDA, only while a House Challenge is running. |
| `7` | Smooth Line. |
| `E` | Eraser. |
| `Enter` | Place the current complete action. |
| `Escape` | Cancel the current preview/action points. |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo. `Ctrl+Shift+Z` also redoes. `Cmd` is accepted in place of `Ctrl` on platforms that use it. |

## Zoom, pan and mini-map

Use **+**, **-** and **Fit** under the board to zoom in, zoom out or fit the board to
the viewport. The mouse wheel zooms when at fit scale; at higher zoom it scrolls
the viewport (hold `Ctrl`/`Cmd` to zoom at the pointer). Drag the board with the
mouse to pan when not drawing; a one-finger touch drag pans except when Pen or
Eraser is selected, and two fingers pinch-zoom and pan. The mini-map shows the whole
board; click or drag on it to navigate the viewport.
The coordinate readout displays the pixel position and current pixel colour.

## Heat map and replay

**Heat Map** toggles a separate activity overlay on the main board. It counts pixels
changed by drawing and erasing actions, not undo/redo. Its legend maps blue to low,
green to moderate, yellow to high and red to very high activity. Zero-activity
pixels are transparent.

Below the board, **Load battle log** loads the current global log for time-lapse
replay. Use Play, the speed selector and the seek bar. If supported, **Record replay
as video (.webm)** downloads a recording. **Export PNG** downloads the current
underlying board image (not the heat-map overlay).

## Normal Battle and House Challenge

Normal Battle is the default warm-up/game state. All connected players share the
board and four team scores.

House Challenge is started globally by an authorized host. Players do not select
House Challenge individually. When the host starts a challenge, the server resets
the shared board and current action history, starts a timer and evaluates all four
teams. Follow the displayed checklist and live marks; final results appear when the
timer ends. A host may also start a timed Normal Battle, which likewise resets the
shared game.

The **Help / Tutorial** button reopens the onboarding walkthrough. The algorithm
lab is linked from the page header.
