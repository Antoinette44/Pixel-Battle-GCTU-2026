# System architecture

**Status: IMPLEMENTED** for the single shared game described here. The multi-room
architecture is **PLANNED** and is documented separately in
[architecture.md](architecture.md) and [implementation-checklist.md](implementation-checklist.md).

## Components

```mermaid
flowchart LR
  Browser["Browser UI<br/>HTML, CSS, app.js"]
  Shared["Shared browser modules<br/>raster, board, palette, activity, codec"]
  Http["Node HTTP server<br/>static files, /api/log, /health"]
  Ws["WebSocket handler<br/>hello, actions, admin"]
  State["One global in-memory game state<br/>board, teams, scores, history, challenge"]
  Files["DATA_DIR<br/>actions.ndjson, archives, challenge results"]
  Evaluator["House evaluator"]

  Browser --> Shared
  Browser <-->|JSON control and snapshots<br/>JSON or binary px deltas| Ws
  Browser -->|GET /api/log| Http
  Http -->|current in-memory log| State
  Ws --> State
  State --> Files
  Files -->|startup replay| State
  State --> Evaluator
  Http --> Browser
```

[`server.js`](../server.js) is both the static HTTP server and the authoritative
game server. [`public/app.js`](../public/app.js) initializes the browser UI, renders
state, previews drawing actions, and manages the WebSocket. The browser and server
share the same algorithm, palette and board code to keep drawing and replay
deterministic.

## Server responsibilities

**IMPLEMENTED** - `server.js`:

- Reads `PORT`, `CANVAS_SIZE`, `COOLDOWN_MS`, `DATA_DIR`, `ADMIN_KEY`, `ZONES` and
  `CHALLENGE_SECS`.
- Serves the `public/` directory, `GET /api/log`, and `GET /health`; mutating HTTP
  methods are rejected.
- Maintains one board, action log, scores, undo/redo history, cooldown maps, player
  connections and challenge timer.
- Validates and rasterizes incoming actions using `public/raster.js`, applies them
  with `public/board.js`, appends the action log, then broadcasts pixel deltas.
- Enforces team-zone boundaries, cooldowns, action sequencing and challenge rules.
- Evaluates House Challenge marks with `lib/house-evaluator.js`.

## Drawing and update flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as server.js
  participant R as raster.js
  participant G as board.js
  participant L as actions.ndjson
  participant P as Connected players
  B->>S: JSON act / undo / redo
  S->>R: validate; dry-run drawing action
  S->>L: append action
  alt append fails
    S->>L: try truncating partial append
    S-->>B: reject; storage error pauses actions
  else append succeeds
    S->>G: apply action to authoritative board
    alt board apply reports error
      S->>L: truncate to saved pre-append offset
      S-->>B: reject; no pixel delta broadcast
    else board apply succeeds
      G-->>S: changed indices, colours and owners
      S->>S: update scores and in-memory history
      S-->>P: ordered px update (binary if negotiated, else JSON)
      S-->>B: JSON acknowledgement
    end
  end
```

The server's action handler does not trust a browser preview. It independently
validates inputs and computes the resulting changed pixels. Drawing actions are
dry-run before persistence; undo and redo are validated by their board operation.
The action is appended before `Board.apply()`. If that operation reports an error,
the server attempts to truncate the appended line and rejects the action. If that
rollback itself fails, the server records a storage error and pauses further actions;
the line may remain for startup validation, so it is not guaranteed to be a
recoverable accepted action. only a successful in-memory apply updates scores and history, broadcasts to
connected player sockets (including the sender; slow sockets may be terminated),
and sends the success acknowledgement. A `px` event contains
the action index `n`, timestamp, player/team/tool metadata, pixel indices, ownership,
colours as needed, and scores in Normal Battle. Clients apply these events in order.
The browser closes and reconnects to obtain a fresh snapshot if an update is out of
sequence.

## Rendering

**IMPLEMENTED** - The framebuffer is palette indices, not an HTML canvas drawing
surface. `app.js` writes image data into `base`, `prev` and optional `activity`
canvases. `renderAll()` redraws the main board after an initialization snapshot;
incremental `px` events update affected pixels, then refresh the minimap. The board
world is CSS-transformed for zoom; the preview and activity canvas are stacked over
the base board.

The minimap and viewport overlays are browser-only presentation. They are not sent
to the server and do not alter the authoritative framebuffer.

## Room boundary

**PLANNED** - There is currently no room manager, room identifier, public lobby,
private-room permission model, or per-room persistence. Every connected player
shares the same state and broadcasts. Future-room design documents must not be read
as evidence that rooms have shipped.
