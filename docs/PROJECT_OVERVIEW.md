# Project overview

**Snapshot:** branch `main`, commit `d73ab7c38e02add18b3749bcf5c9217163ac2e94`.

## What Pixel Battle is

**IMPLEMENTED** - Pixel Battle is a real-time multiplayer pixel-art game created as
a CSSD 315 Computer Graphics group project at Ghana Communication Technology
University. Connected players share one pixel board and compete as members of four
teams. A server-authoritative timed House Challenge is also available.

The current application is best understood as one shared game instance with a global
challenge mode, not a lobby of separate games. The browser join flow asks for a player
name and team. It does not ask a player to select a mode. A host can start either a
Normal Battle or a House Challenge for everyone; starting either resets the shared
board and current action history.

## Capabilities

| Capability | Status | Notes |
|---|---|---|
| Shared multiplayer board, four teams and live scores | IMPLEMENTED | One server-owned board and score array. |
| Drawing, erasing, ownership-aware undo/redo | IMPLEMENTED | Server validates each action. |
| Normal Battle and timed House Challenge | IMPLEMENTED | Host starts a global challenge; not isolated rooms. |
| House scoring by server-side evaluation | IMPLEMENTED | Deterministic evaluator; see [Game modes](GAME_MODES.md). |
| Binary `pxb-v1` pixel delta delivery | IMPLEMENTED | Negotiated per WebSocket; JSON remains compatible. |
| Action log and time-lapse replay | IMPLEMENTED | One active `actions.ndjson` log. |
| HSB activity heat map | IMPLEMENTED | Rebuilt from the action log and updated from pixel events. |
| Dynamic rooms, public lobby and Quick Play | PLANNED | Described by the preserved future architecture docs only. |
| Private rooms, invitation links and room-scoped state | PLANNED | Not present in the current protocol or server model. |
| Durable PostgreSQL persistence and room recovery | PLANNED | Current persistence is local filesystem-based. |

## Technology

- **IMPLEMENTED:** browser UI uses HTML, CSS and plain JavaScript; there is no
  frontend framework or build step.
- **IMPLEMENTED:** Node.js HTTP server serves static files and small HTTP endpoints.
- **IMPLEMENTED:** the `ws` package provides WebSockets.
- **IMPLEMENTED:** shared CommonJS/browser modules implement rasterization, board
  operations, palette conversion, activity calculation and binary encoding.
- **IMPLEMENTED:** Render deployment configuration is in [`render.yaml`](../render.yaml).
- **NOT VERIFIED:** the availability and current runtime behavior of the public
  deployment were not tested as part of this documentation task.

See [System architecture](SYSTEM_ARCHITECTURE.md), [Deployment and configuration](DEPLOYMENT_AND_CONFIGURATION.md),
and [Testing and performance](TESTING_AND_PERFORMANCE.md) for details.

## Current limitations

The server stores one global game state in process memory and persists drawing actions
to files. It does not partition state, players, history, scores, challenge timers or
permissions by room. Player identity and team restoration depend partly on browser
storage and server-process memory. See [Game state and persistence](GAME_STATE_AND_PERSISTENCE.md).

## README accuracy notes

The existing top-level README is not a complete specification of the running code:

- Its claim that players choose between two independent game experiences is
  misleading: the host selects one global challenge mode, and there is no individual
  mode selection or independent game state.
- It says the player selects Build a House Challenge during onboarding; the UI
  actually collects a name and team, and host controls start the challenge.
- It calls the palette a 16-colour palette; the source defines 16 designed colours
  plus four team colours, for 20 entries total.
- Its simplified project tree is explicitly incomplete. Current modules include
  `public/board.js`, `public/activity.js`, `public/px-codec.js`, and test/script files.
- The source comment in `server.js` says the default port is 3000, but its code
  defaults to 4000.
- The README's `npm run loadtest` alias runs the older `tools/loadtest.js`;
  `scripts/load-test.js` is the documented loopback-only protocol-aware tester.
