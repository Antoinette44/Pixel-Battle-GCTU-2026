# Game state and persistence

## In-memory state

**IMPLEMENTED** - `server.js` creates one global game state at process startup:

- `board`: `public/board.js` holds the palette-index framebuffer, owner action index,
  team ownership, and before/after records needed for undo/redo.
- `scores`: four counts of currently team-owned pixels.
- `log`: accepted action entries in order, including undo and redo entries.
- `mine` and `redone`: per-player-key action positions for undo/redo availability.
- `nextAllowed` and `nextUndo`: per-player cooldown maps.
- `teamOf` and `playerSockets`: current in-memory player/team and active connection maps.
- `ch`: global challenge mode, timer, final scores and winners.
- House evaluation results: recalculated from the active board/log in House mode.

Framebuffer indexing is row-major: `index = y * width + x`. Each framebuffer cell
is a `Uint8Array` palette index; ownership is a separate `Int8Array`, and `owner`
stores the action-log position responsible for a pixel. An unowned pixel has team
and action owner `-1`.

## Action persistence and startup

The server uses `DATA_DIR/actions.ndjson` as the active source from which it rebuilds
the board. On startup, `loadLog()` reads each entry, validates it, and applies it
through the same `Board.apply()` function used for live play. It reconstructs
scores, action ownership and undo/redo tracking. Invalid entries stop replay and
pause play until a host reset; `/health` returns an error status while storage is
unavailable.

For accepted actions, the server writes the action record before applying it to the
in-memory board and before broadcasting. If the append fails, a partial write is
truncated to its starting offset when possible, `storageError` is set and actions
are rejected. If `Board.apply()` reports an error after a successful append, the
server attempts to truncate the line and rejects the action without broadcasting.
If that rollback fails, `storageError` is set and the line may remain; startup then
validates and replays the file, and can itself stop at an invalid entry. Thus, only
an action successfully applied in memory is acknowledged and broadcast as accepted.

If the process stops after a successful append and successful in-memory apply but
before a broadcast, a later process startup replays that entry; reconnecting clients
receive the resulting snapshot. There is no separate transactional database,
write-ahead replication service or event outbox.

## Reset and challenge result files

**IMPLEMENTED** - A host reset copies a non-empty active log to
`actions-<timestamp>.ndjson`, writes a temporary empty file, then atomically replaces
the active log. It clears board, scores, undo/redo and cooldown state and broadcasts
a reset followed by fresh snapshots. Teams are retained for connected players.
Starting either challenge also performs this reset.

Completed House Challenge results are attempted as timestamped JSON files named
`challenge-result-<timestamp>.json`. Results are not restored into live game state
after restart, and no retention or cleanup policy is implemented.

## Persistence limitations

| Area | Status | Current behavior |
|---|---|---|
| Board and accepted action history | IMPLEMENTED | Reconstructed from the active NDJSON file. |
| Undo/redo after restart | IMPLEMENTED | Rebuilt by replaying the action sequence. |
| Team assignment across process restart | PARTIALLY IMPLEMENTED | Kept in memory during a process; a browser refresh can restore it while that server process remembers the session. A refresh after process restart is rejected as an expired session and requires joining again. |
| Active challenge timer/state after restart | NOT IMPLEMENTED | Challenge begins in idle state; the timer is not durably recovered. |
| Completed challenge result archival | PARTIALLY IMPLEMENTED | JSON result files are written; no API/retention/recovery policy is provided. |
| Multiple room states and recovery | PLANNED | No room identifiers or per-room logs exist. |
| PostgreSQL persistence | PLANNED | The present application has no PostgreSQL dependency or schema. |

The default `DATA_DIR` is a repository-local `data` directory. On Render, the
manifest sets it to `/var/data` and declares a persistent disk. Filesystem persistence
is only as durable as the deployment's configured storage.
