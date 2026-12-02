# Multiplayer and networking

## Connection and identity

**IMPLEMENTED** - A browser opens a WebSocket at the same host as the static site
and sends a JSON `hello` with its local-storage player ID, display name, selected
team, and `pxBinary: 1`. The server validates the ID format, sanitizes the name,
assigns/retains the team, sends an `init` snapshot and then confirms binary support
with `{t:"pxBinary", version:1}`.

The browser stores its player ID, name, team and joined flag in local storage. A
refresh sends `resume: true`; the server accepts it only if that ID is still present
in its in-memory `teamOf` map, then restores the remembered team (including during a
running challenge). If the server process has restarted, the map is empty: the server
sends `{t:"session", ok:false}` and closes the socket, and the browser returns to the
join flow. Browser storage alone is not a durable server session.

If a second socket says hello with an ID that already has an active socket, the
server closes the old socket with code 4001 and makes the new socket active. The old
browser shows a "session active elsewhere" state and does not automatically retry.
An explicit `leave` deletes the ID from `teamOf` and `playerSockets`, sends `left`,
and closes the connection; the browser clears its joined flag but retains the local
ID, so a later join is a fresh session rather than a resume. A team choice supplied
on a fresh join is stored by the server; changing teams later is refused while a
challenge is running.

## Messages

All client-to-server messages are JSON, including drawing input. Important types:

| Type | Direction | Purpose |
|---|---|---|
| `hello` | client -> server | Establish identity/team and optionally request pxb-v1. |
| `init` | server -> client | Board snapshot, ownership, scores (Normal Battle), action count, cooldown, team and challenge state. |
| `act` | client -> server | Validated drawing action and monotonic per-socket sequence number. |
| `undo`, `redo` | client -> server | Request a history operation. |
| `ok`, `rej`, `undone`, `redone` | server -> client | Action acknowledgment/result. |
| `px` | server -> clients | Ordered pixel delta after drawing, undo or redo. |
| `team` | both | Client requests a team change; server confirms or refuses it. |
| `online`, `reset`, `ch`, `house`, `houseWatch`, `houseFinal` | server -> clients | Presence, reset, challenge and evaluation updates. |
| `admin`, `watch` | client -> server | Host challenge/reset and restricted score-watch requests. |
| `adm`, `watch` | server -> client | Host command and watch authorization replies. |
| `left`, `session` | server -> client | Leave/session restoration outcomes. |

`GET /api/log` provides the current action log as JSON. It is not room-scoped or
player-scoped. Static assets and `/health` use HTTP. HTTP mutation methods are
rejected; admin actions are WebSocket messages.

## `pxb-v1` binary deltas

**IMPLEMENTED** - Capability is negotiated per connection through `pxBinary: 1`.
Only `px` pixel updates are eligible for binary delivery, and only to a client for
which the server recorded that capability. The browser sets `binaryType` to
`arraybuffer`, decodes synchronously with `public/px-codec.js`, and forwards the
canonical decoded event to the same `px` handler used for JSON. Old clients that do
not negotiate continue to receive JSON.

The codec has `PB` magic bytes, version 1 and a pixel-update opcode; it uses
varints for sequence, timestamp, player-name length, delta-coded pixel indices and
scores, and bit-packs teams and palette colours. Smooth Line/undo/redo carry
per-pixel colours. The codec bounds frames to 64 KiB and updates to 1500 pixels,
validates all fields before returning an event, and rejects malformed, truncated,
unsupported or out-of-board data. There is no message batching.

Initial snapshots, action logs, `init`, acknowledgments, challenge/evaluation and
control messages remain JSON. Binary transport changes representation only; it does
not implement a different pixel-application path.

## Ordering, recovery and limits

Each drawing/undo/redo request has a client `seq`, and each accepted action receives
a server log index `n`. Clients require the next `px.n` in order. A gap or duplicate
sequence is rejected; out-of-order server events cause the browser to close and
reconnect for a fresh initialization snapshot. The server rejects WebSocket payloads
larger than 8192 bytes and closes malformed JSON/control messages.

WebSocket origins are checked against the request host for browser clients. The
server also limits buffered outbound data by terminating slow clients. These are
implementation protections, not a complete room-level authorization system.
`/api/log` exposes the global log to any caller, and there are no room-scoped
spectator or replay permissions.

## Security and authorization

**PARTIALLY IMPLEMENTED** - Host operations require a configured `ADMIN_KEY`, or
when no key is configured are restricted to direct loopback requests. A `?host`
view reveals controls but does not itself authorize them. Host-watch access is
socket-scoped and revalidated.

The game has no lobby accounts, private-room codes, invitation tokens, room roles
or public reset votes. Those features are **PLANNED** and require separate
authorization design before being exposed.
