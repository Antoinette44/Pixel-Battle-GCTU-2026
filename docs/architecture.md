# Pixel Battle Dynamic Rooms: Architecture Specification

**Status:** Proposed; not implemented.
**Inspected revision:** branch `main`, commit `d73ab7c38e02add18b3749bcf5c9217163ac2e94` (`Verify binary protocol in multiplayer load test`).
**Scope:** Self-service multiplayer lobby with multiple isolated Normal Battle and House Challenge rooms. This document does not authorize implementation or migration.

## Implemented baseline vs. planned system

### Implemented in the inspected revision

- One global Normal Battle board, action log, scores, undo/redo state, cooldowns, player/team mappings, and challenge state in [`server.js`](../server.js).
- A single append-only `actions.ndjson` history and a single `/api/log` endpoint.
- House Challenge evaluation and configuration in [`lib/house-evaluator.js`](../lib/house-evaluator.js) and [`lib/house-config.js`](../lib/house-config.js).
- WebSocket `px` updates with per-client `pxBinary: 1` negotiation and legacy JSON delivery.
- A client heat map and replay path in [`public/app.js`](../public/app.js).
- One Render web service and a persistent `/var/data` disk in [`render.yaml`](../render.yaml); no PostgreSQL service is configured.

### Planned, not implemented

The inspected revision has no dynamic room manager, per-room storage, lobby or Quick Play, private invitations, room-scoped authorization, reset voting, creator recovery, or durable multi-room sessions. The `/api/log` history is not room-scoped. The plans below describe new behavior; they are not claims about current features.

## Product and room invariants

1. **Each player chooses a preferred mode in the lobby.** Quick Play uses that preference to find or create a room. A room has one server-assigned, immutable mode; every player in it plays that mode. Choosing another mode requires leaving and joining another room. A private invitation identifies its room and mode; the UI shows that mode before joining.
2. A room is the isolation boundary for its board, teams, scores, accepted actions, undo/redo, cooldowns, challenge timer, evaluation, and results.
3. The server validates every action and role. A room ID, player display name, team field, or invitation URL is not by itself authority to mutate state.
4. No owner or project administrator is required for matchmaking, House Challenge starts, timers, room cleanup, or public reset votes.
5. Public and private visibility affect discovery and authorization, never game-rule validation.
6. Completed results and replay history are retained only according to configured policy and are not erased by a room reset.

## Room and match lifecycle

Room lifecycle and match lifecycle are separate so a room can retain history while its current match changes.

### Room lifecycle

| State | Meaning and transitions |
|---|---|
| `open` | Joinable and eligible for matchmaking if public and not full. Normal Battle is playable immediately. |
| `idle` | No connected players. The room remains recoverable until its configured inactivity expiry. A valid returning member may reactivate it before expiry. |
| `closed` | No longer joinable or playable. Retained history remains available to authorized viewers. |
| `expired` | Room metadata and history have passed their configured retention windows and can be deleted. |

Creation makes a Normal Battle room `open`. A House room is `open` while its match is `forming`; it becomes active when readiness is met. A completed public House room is read-only and excluded from Quick Play. A private room manager may start a new match epoch after completion; the completed result remains immutable.

When the last player disconnects, reconnect grace applies to the member session, then the room enters `idle`. A reconnect or valid rejoin before expiry returns it to `open`. Expiry closes the room first; deletion occurs only after the history retention policy permits it.

### Match lifecycle

- **Normal Battle:** a room's current match is playable while the room is open. An authorized reset archives the current epoch and initializes a new board, scores, action sequence, undo/redo state, and cooldown state.
- **House Challenge:** `forming -> running -> completed`. The database stores an absolute start/deadline. At the deadline the server finalizes the evaluation and immutable result. A reset archives the old epoch as `reset`/`aborted`, then creates a new forming epoch; it does not erase the old log or result.
- Accepted actions, undo/redo, replay, and heat-map reconstruction are scoped to a room and match epoch. Activity heat-map counting remains based on successfully changed pixels in accepted drawing actions; undo/redo are excluded.

## Initial configurable limits and defaults

These are proposed operational defaults, not values found in the current application. All are server-side configuration with validated bounds; clients cannot raise them. Product approval is required before setting production values.

| Setting | Proposed default | Enforcement |
|---|---:|---|
| `MAX_ROOMS` | 100 simultaneous rooms | Reject room creation and Quick Play room creation at capacity; never evict an active room to make space. |
| `MAX_ROOMS_PER_SESSION` | 3 owned rooms | Enforced for room creation, including private rooms. |
| `ROOM_CREATE_LIMIT_PER_SESSION` | 3 creations per hour | Rate-limit repeated create/close cycles. |
| `MAX_CONNECTIONS` | 1,000 active WebSocket connections | Service-wide admission limit, including spectators. |
| `MAX_CONNECTIONS_PER_IP` | 50 | Proxy-aware, configurable guardrail; identity/session limits remain primary. |
| `MAX_PLAYERS_PER_ROOM` | 50 | Per-room player cap; configured room limits may be lower, never higher than the service cap. |
| `MAX_SPECTATORS_PER_ROOM` | 20 | Per-room read-only connection cap. |
| `MAX_HISTORY_STORAGE_BYTES` | 10 GiB | Service-wide retained action, snapshot, and result budget. |
| `MAX_ROOM_HISTORY_BYTES` | 100 MiB | Per-room/epoch storage budget. |
| `PUBLIC_ROOM_IDLE_TTL` | 30 minutes | Starts when a public room has no connected players. |
| `PRIVATE_ROOM_IDLE_TTL` | 24 hours | Starts when a private room has no connected players. |
| `COMPLETED_HISTORY_RETENTION` | 30 days | Applies to completed results and replay history; may be set separately by mode or visibility. |
| `CREATOR_RECONNECT_GRACE` | 60 seconds | Time to recover management before transfer to another eligible player. |
| `PUBLIC_RESET_VOTE_DURATION` | 60 seconds | Vote timeout; a timeout fails the vote. |
| `PUBLIC_RESET_VOTE_COOLDOWN` | 5 minutes | Starts when a valid vote opens, whether it passes, fails, or expires. |
| `HOUSE_READY_MIN_PLAYERS` | 4 players | House Challenge starts immediately when this threshold is reached. |
| `HOUSE_READY_MAX_WAIT` | 60 seconds | At expiry, start with at least one player; if none have joined, do not start. |
| `ROOM_SNAPSHOT_INTERVAL_ACTIONS` | 500 accepted events | Snapshot after this many events or 60 seconds, whichever comes first. |

At 80% of the history budget, alert operators and stop creating rooms if needed to preserve capacity. A hard storage limit must never cause silent truncation: reject a write before changing game state, return a clear error, and alert operators. Do not delete unexpired results or history to make room.

## Lobby, room creation, and matchmaking

- The lobby lets each player choose **Normal Battle** or **House Challenge**. The selected preference is a matchmaking request, not a mutable room property.
- **Quick Play** selects a suitable public room of the chosen mode or creates one. Selection and membership assignment are atomic. Prefer the most-filled eligible room, then oldest creation time, to avoid fragmenting players across rooms.
- Normal Battle Quick Play considers open, non-full public Normal Battle rooms.
- House Quick Play prefers forming rooms. It may use a running room only if it has capacity and at least half the configured challenge duration remains; otherwise it creates a room. This threshold is configurable.
- A newly created House room starts when `HOUSE_READY_MIN_PLAYERS` is reached. At `HOUSE_READY_MAX_WAIT`, it starts with one or more players. The timer and evaluation are always server-controlled. The existing validated House duration bounds remain in force.
- A player may choose a team subject to existing room rules; server-side team assignment and the four-team rules remain room-local.
- The public browser exposes only safe summaries: room ID, mode, state, player count, configured capacity, and applicable House timing. It never exposes a board, action log, session credential, or invitation secret through the listing.
- Private rooms are excluded from public listings. Joining by room ID still requires a valid invitation capability.
- Current clients without a mode or room selector default to Normal Battle Quick Play. New clients use the selected preference or explicit room/invitation flow.

## Permissions, reset voting, and creator recovery

### Roles

- **Player:** can act, undo/redo, choose an allowed team, and vote in their room under existing game rules.
- **Spectator:** receives read-only updates and authorized replay/results; cannot draw, undo/redo, vote, or manage.
- **Room manager:** may manage only the room whose manager capability they hold. A private-room manager can rotate/revoke invitations, change permitted settings within service limits, close the room, or reset it. They cannot alter board pixels, scores, logs, validation, cooldowns, or completed results directly.
- **Public-room manager:** may transfer management and perform non-destructive room administration, but cannot bypass a public reset vote or remove retained history.
- **Operator:** retains a separate, audited break-glass path. It is not required for normal play or House Challenge operation.

An invitation permits joining only. It does not confer management. Player IDs supplied by a client, display names, IP addresses, and browser-local values are not proof of ownership.

### Public reset votes

1. A vote can be opened by a connected, non-spectator member when there is no active vote and the room cooldown has elapsed.
2. The server snapshots the eligible set at vote opening: connected player sessions in the room, excluding spectators. Later arrivals do not join the eligible set and cannot vote in that vote.
3. Approval requires `yesVotes > eligiblePlayers / 2`; abstentions count as not approving. A one-player room therefore requires that player's approval.
4. Each stable session can cast one vote. Repeated submissions from the same session are rejected or treated idempotently; they never add votes. Opening the vote counts as the initiator's request, not as an implicit yes vote.
5. Disconnecting after the snapshot does not remove that session from the denominator or erase its recorded vote. Reconnecting with the same valid session restores the same eligibility and vote; it cannot cast another. A new session cannot inherit the old session's vote.
6. Late arrivals, spectators, duplicate sockets for one session, and unauthorized users cannot change the denominator or vote count.
7. A vote passes as soon as the strict-majority threshold is reached. It fails on timeout or as soon as that threshold becomes impossible. A valid vote opening consumes the cooldown regardless of outcome.
8. A passed vote archives the current epoch and starts a fresh one. A House reset marks the current run reset/aborted and returns to forming; it never deletes completed history.

### Creator recovery and host transfer

- Room creation issues a high-entropy management capability and a separate one-time recovery code. The server stores hashes, not plaintext. The recovery code is shown once and must be saved outside browser storage.
- If browser storage or the management capability is lost, the creator may present the recovery code over TLS. The server rotates the management capability and invalidates the old one. A valid existing creator session may also reconnect during the grace period.
- The server must not infer ownership from a display name, player ID, IP address, or device fingerprint.
- If neither the original capability nor recovery code is available, the creator cannot reclaim management by identity claim. After the 60-second grace period, management transfers to the earliest-joined eligible connected player; ties are broken by stable session ID. The transfer is announced and audited.
- If no eligible connected player exists at grace expiry, management remains dormant; the first eligible player may receive it. The room itself remains governed by its idle expiry. Rejoining without recovery credentials grants ordinary player permissions only.
- An explicit transfer is allowed to an active player in that room. There is exactly one active manager capability at a time.

### Replay and result access

All history, snapshots, heat-map history, and results are authorized per room. A valid member may access that room's history for the retention period. A private invitation code grants admission to an open room, not access to completed history by itself. A future replay-only capability, if desired, must be separately scoped and revocable.

## PostgreSQL persistence, ordering, and crash recovery

PostgreSQL is the durable source of truth. The initial deployment has one authoritative Node.js server; it may cache room boards and active socket sets in memory, but it does not rely on that memory for recovery.

Expected durable entities include:

- Rooms and immutable mode/visibility/settings.
- Sessions, room memberships, role/manager capability hashes, and reconnect state.
- Invitation-code hashes, expiry, and revocation.
- Match epochs, ordered action events, periodic board/ownership/score snapshots.
- Reset votes and their snapshotted eligible-session set.
- Immutable completed results and retention metadata.

For an accepted action, the server validates and rasterizes first, then commits the room/epoch sequence, action, idempotency key, and room version in one transaction. Only after commit does it apply the deterministic state change and broadcast. A failed transaction causes no state mutation or broadcast.

**Crash between commit and broadcast:** after restart, replay reconstructs the committed action from PostgreSQL. Reconnecting clients send their last room/epoch sequence and receive the missing canonical updates or a snapshot plus later deltas. Unique room/epoch sequence and action idempotency constraints prevent duplicate application. If a frame was delivered before a crash but its acknowledgement was not, the client deduplicates by sequence. This provides recoverable at-least-once delivery without changing action order.

Undo/redo stacks and replay are rebuilt from ordered events and snapshots. Heat-map activity is derived from successful changed-pixel deltas in accepted drawing actions and excludes undo/redo. House evaluation is recomputed from that room's board and log; the persisted deadline is not extended by a restart. The existing binary and JSON transports continue to decode into the same canonical client update handler.

## Security and private-room release gate

Private-room creation, invitation issuance, and invite joining must remain disabled until all minimum controls below are implemented and tested:

- Server-issued high-entropy player/session credentials; secure storage of only token hashes; no authorization based on client-selected IDs.
- Room-scoped authorization on WebSocket join, actions, snapshots, logs, replay, spectators, results, invitations, votes, and manager operations.
- Cryptographically random invitation and recovery secrets, hash-at-rest storage, rotation/revocation, expiry, constant-time comparison where applicable, and rate limits on guessing/recovery.
- Permission checks on every command; immutable room mode; server-side capacity and input validation.
- Origin checks, TLS, payload/message-size bounds, connection and request limits, and safe handling of user-visible names.
- Tests for wrong-room access, forged roles, reused/revoked/expired invitation codes, recovery-code rotation, session replay, and cross-room data leakage.
- No invitation, recovery, or session secrets in logs, analytics, room listings, or error messages.

Do not expose private-room UI or APIs while any release-gate check is failing. Public rooms also require server-side action validation and room isolation before they are exposed.

## Deployment and service limits

Initially deploy one authoritative Node.js service backed by managed PostgreSQL. The current [`render.yaml`](../render.yaml) has one web service and a persistent disk but no database; deployment changes are a later approved implementation task. Apply schema migrations before readiness, use health/readiness checks that include database availability, and handle shutdown by stopping new matchmaking, committing work, closing sockets, and allowing reconnect.

Single-process ownership is an intentional initial limit. Do not run multiple authoritative workers with independent room caches. Future horizontal scaling requires room ownership/leases or room partitioning and cross-instance message routing; WebSocket stickiness alone is insufficient.

Enforce the configurable service-wide room, creation-rate, connection, and retained-history limits in the table above. Track usage and alert before caps. At a hard history limit, stop new room creation and reject writes that cannot be durably stored before any game-state change; never silently drop history.

## Migration, backup, rollback, and recovery procedures

### `actions.ndjson` migration

1. Enter a maintenance/read-only window and stop action writes.
2. Verify a PostgreSQL backup/PITR point exists. Copy the original `actions.ndjson` byte-for-byte to immutable backup storage and record its SHA-256, byte size, and line count.
3. Run a dry-run importer against a staging database. Import legacy history into a designated legacy Normal Battle room/epoch unless an operator explicitly verifies another mode.
4. Make imports idempotent using the source file checksum and unique source sequence. Do not rename, delete, or overwrite the original file during import.
5. Compare line/event counts, sequence ordering, replayed framebuffer/ownership/scores, and representative undo/redo results. Validate heat-map counts and House results separately where history provenance is known.
6. Cut over only after acceptance checks pass; retain the source backup and migration report for the approved retention period.

### PostgreSQL migrations and rollback

- Use versioned, reviewed, idempotent migrations. Prefer expand/contract changes: add compatible schema first, deploy code that can use it, migrate data, then remove obsolete schema only in a later release.
- Take a verified backup before each production migration and test restore in staging. Do not run destructive DDL in the same release as room-data cutover.
- If cutover has not occurred, abort and leave the existing application and NDJSON untouched.
- After room writes begin, do not roll back to the old single-room application as though it can serve the new data. If the deployed application is incompatible, enter maintenance mode and keep PostgreSQL intact; deploy a compatible rollback or forward fix.
- Restoring a pre-cutover database/file snapshot after new writes would lose those writes. It is allowed only as an explicitly approved recovery with a declared data-loss window and preserved exports of post-cutover room events.
- Test both application rollback with additive schema and point-in-time database restore before production cutover.

## Assumptions requiring product/operator approval

The user approved the broad architecture and specified the reset majority, cooldown requirement, creator scope/grace, House auto-start, Quick Play, invitations, configurable limits/expiry/retention, and PostgreSQL with one authority. The following initial values or policies are proposed here but were not specified by the user:

1. The numeric service limits and retention/expiry durations in the defaults table, including the 10 GiB history budget and per-room cap.
2. House readiness of four players, with a 60-second fallback start for one or more players; the running-room Quick Play threshold of half the challenge duration.
3. Whether a one-player public room may reset itself by passing the strict-majority vote.
4. Whether completed public-room replays should ever be publicly visible without prior membership; this specification defaults to membership-scoped access.
5. The recovery-code UX and support policy. This specification assumes anonymous guest sessions with offline recovery codes, not accounts, email verification, or manual identity recovery.
6. The deployment provider's PostgreSQL backup/PITR capability and the production storage quota.
7. The hard-limit behavior: stop creating rooms and reject actions that cannot be durably stored, without deleting unexpired history.
