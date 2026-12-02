# Replay and activity

## Action log

**IMPLEMENTED** - Accepted drawing, undo and redo actions are appended to
`actions.ndjson` with an order number, timestamp, player name, short hashed player
key, team, tool and tool parameters. Fill actions include their clipping rectangle
so replay reproduces the same region. The API `GET /api/log` returns the one current
log with board size.

The player identifier in the log is a short hash used for undo reconstruction rather
than the browser's secret session ID. The log still includes player display names
and action details. The endpoint is global and has no authentication or room
filtering.

## Time-lapse replay and recording

**IMPLEMENTED** - In `public/app.js`, the replay controls fetch `/api/log`, recreate
a board with `Board.create()`, and apply each action with `Board.apply()`. The user
can seek, play at selectable rates or fit a replay into 30/60 seconds. If supported
by the browser, `MediaRecorder` captures the replay canvas as a WebM download.
Undo and redo are replayed as history operations, not rewritten as drawing actions.

## Activity heat map

**IMPLEMENTED** - The optional overlay is off by default. When enabled after joining,
the client fetches the action log and rebuilds per-pixel activity through the shared
board module. An action contributes once for each pixel that it successfully
changes; the `Activity` module excludes undo and redo. Eraser actions count when
they change pixels. It includes all four teams because counts are not filtered by
owner/team.

Live `px` updates are applied in action-index order. While the initial log request is
in flight, the client queues incoming actions and applies them afterward; action
indices prevent duplicate counting when the HTTP log already includes an update.
Sequence gaps invalidate and rebuild the activity state. Updated pixels are
coalesced in a `requestAnimationFrame` render batch.

The activity colour hue moves from blue at low activity through green and yellow to
red at high activity. The overlay uses full alpha for active pixels; zero-activity
pixels remain transparent. It is a separate canvas, so it does not change board
colours, ownership, scores, action history or network messages. The legend labels
representative counts 1, 4, 8 and 16+.

## Mini-map

**IMPLEMENTED** - The mini-map renders the board image and viewport position for
navigation. It is not an activity heat-map view: the heat overlay is displayed on
the main canvas only.

## Retention and access limitations

There is no configured retention policy for archived logs or completed challenge
result files. `/api/log` exposes the current global log, and replay has no room-level
access control. Room-scoped replay, protected history and retention management are
**PLANNED**, not current features.
