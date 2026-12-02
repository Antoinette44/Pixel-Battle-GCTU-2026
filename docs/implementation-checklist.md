# Dynamic Rooms Implementation Checklist

**Status:** Proposed checklist; no implementation has started.
**Inspected revision:** `main` at `d73ab7c38e02add18b3749bcf5c9217163ac2e94`.
**Gate:** Do not begin Stage 1 until the user approves this specification and resolves or accepts the assumptions listed in [`architecture.md`](architecture.md).

## Current status

- [x] Architecture inspected and proposed.
- [x] Existing single-room, action-log, House Challenge, heat-map, and binary transport behavior identified.
- [ ] Dynamic rooms or lobby implemented.
- [ ] PostgreSQL schema or migration created/run.
- [ ] Private rooms or invitations exposed.
- [ ] Deployment settings changed.

## Stage 0 — Confirm policy and operational budgets

- [ ] Approve service limits: simultaneous rooms, per-session creation cap/rate, WebSocket connections, room player/spectator caps, history budget.
- [ ] Approve room inactivity and completed-history retention values.
- [ ] Approve House readiness thresholds, fallback behavior, and running-room Quick Play threshold.
- [ ] Approve reset-vote timeout/cooldown and one-player-room interpretation.
- [ ] Approve replay visibility after completion.
- [ ] Approve anonymous guest-session recovery-code model and recovery support policy.
- [ ] Confirm PostgreSQL backup/PITR and production storage limits.
- **Acceptance:** every configurable limit has a documented default, validated range, enforcement point, and observable usage metric; no unresolved policy silently becomes a production default.

## Stage 1 — Security and persistence foundation

- [ ] Add PostgreSQL connection management, migration runner, transaction helpers, and health/readiness checks.
- [ ] Implement server-issued session credentials with hashed-at-rest persistence and reconnect validation.
- [ ] Implement room-scoped authorization primitives before adding private-room APIs.
- [ ] Implement hashed, revocable invitation and recovery capabilities; add rate limiting and audit events.
- [ ] Implement service-wide admission limits and explicit limit errors; reject before any state mutation.
- [ ] Add authorization tests for forged player IDs/roles, wrong-room actions, session replay, invite guessing/revocation/expiry, recovery rotation, and cross-room reads.
- **Acceptance:** all security gate tests pass; private-room endpoints remain unavailable until the gate is satisfied; no credentials appear in logs or responses.

## Stage 2 — Room data model, event persistence, and legacy migration tooling

- [ ] Create versioned PostgreSQL schema for rooms, epochs, sessions/memberships, invites, votes, action events, snapshots, and immutable results.
- [ ] Implement room-scoped event sequence and action idempotency constraints.
- [ ] Implement per-room snapshot and replay reconstruction using existing board/evaluator logic.
- [ ] Add dry-run and idempotent `actions.ndjson` importer with checksum/source metadata.
- [ ] Implement pre-migration backup verification, state comparison, and rollback runbook.
- [ ] Test restore from PostgreSQL backup/PITR in a non-production environment.
- **Acceptance:** a room reconstructed from snapshot plus events matches its canonical board, ownership, scores, undo/redo availability, heat-map activity, and House evaluation; re-running the importer creates no duplicate events.

## Stage 3 — Room-isolated game server and protocol compatibility

- [ ] Replace global gameplay state with room-owned state and room-scoped connection membership.
- [ ] Route drawing, eraser, flood fill, undo/redo, score, team, online, challenge, evaluation, replay, and reset events to only the selected room.
- [ ] Keep mode immutable after room creation; reject mismatched mode/join requests.
- [ ] Keep binary `pxb-v1` and legacy JSON delivery per socket; decode both into the existing canonical update path.
- [ ] Preserve successful changed-pixel heat-map counting, excluding undo/redo.
- [ ] Test concurrent rooms, all drawing tools, team/score isolation, House timer/evaluation isolation, action ordering, and mixed binary/legacy clients.
- **Acceptance:** two rooms can draw simultaneously with no state or message leakage; existing Normal Battle, House Challenge, heat-map, replay, undo/redo, and binary behavior remain correct within a room.

## Stage 4 — Quick Play, room browser, and public room creation

- [ ] Add lobby mode selection and make the chosen preference explicit in Quick Play.
- [ ] Add safe public-room listing and public room creation.
- [ ] Implement atomic matchmaking: join a suitable non-full public room or create one.
- [ ] Preserve the legacy no-mode hello default as Normal Battle Quick Play.
- [ ] Enforce room, creation-rate, connection, and player caps under concurrent requests.
- [ ] Add tests for simultaneous joins at capacity, simultaneous room creation, mode mismatch, completed-room exclusion, and rate-limit behavior.
- **Acceptance:** mode preference selects a room of that immutable mode; Quick Play joins or creates exactly one eligible room; public listings expose no private/session/history secrets.

## Stage 5 — House Challenge lifecycle, votes, and creator management

- [ ] Add server-controlled House forming/readiness/deadline transitions and restart recovery.
- [ ] Add public reset vote with snapshotted eligible sessions, strict `>50%` approval, timeout, and cooldown.
- [ ] Add creator recovery code, capability rotation, grace-period reconnect, deterministic host transfer, and audit trail.
- [ ] Add private-room management authorization, scoped settings, invite rotation/revocation, and closure.
- [ ] Add retention-safe reset epochs and immutable completed results.
- [ ] Add reset-vote manipulation tests:
  - [ ] Eligible player disconnects after vote opens; denominator remains fixed.
  - [ ] Same player reconnects with same session and retains exactly one vote.
  - [ ] Duplicate vote message and duplicate WebSocket session do not add votes.
  - [ ] Late arrival is excluded from the existing vote and cannot vote in it.
  - [ ] New session cannot inherit a disconnected player's vote.
  - [ ] Vote expires, passes only above 50%, and consumes cooldown on all valid outcomes.
- **Acceptance:** vote counts are stable under disconnect/reconnect/duplicate/late-arrival cases; only the current manager can manage its room; creator recovery and transfer cannot grant cross-room access.

## Stage 6 — Browser lobby, private invitations, and scoped history

- [ ] Add mode selection, Quick Play, public browsing, room creation, code/link joining, and selected-room display.
- [ ] Add private-room create/join controls only after Stage 1 security acceptance.
- [ ] Scope `/api/log`, snapshot, replay, heat-map history, spectator, and results requests to room and session authorization.
- [ ] Ensure private invitation codes grant admission only and do not expose completed history by themselves.
- [ ] Test browser storage loss, recovery-code flow, invalid invitation UX, mode display, and read-only spectator behavior.
- **Acceptance:** every lobby action is room- and mode-correct; private room and history data cannot be retrieved by an unauthenticated or wrong-room client.

## Stage 7 — Crash recovery, migration cutover, and deployment

- [ ] Test process crash after PostgreSQL action commit but before in-memory apply/broadcast.
- [ ] Verify restart replay restores that action exactly once and reconnecting clients receive the missing sequence.
- [ ] Test crash after broadcast but before client acknowledgement; client deduplicates on room/epoch sequence.
- [ ] Verify undo/redo, replay, heat-map activity, and House evaluation/deadline after recovery.
- [ ] Add graceful shutdown, migration readiness, database health handling, usage alerts, and scheduled cleanup.
- [ ] Execute legacy-log migration first in staging, then verify checksums, event counts, board/score replay, and rollback.
- [ ] Run backup restore and compatible application rollback exercises before production cutover.
- [ ] Keep the service in maintenance mode if an old single-room binary cannot safely serve post-cutover multi-room writes.
- **Acceptance:** committed actions and results survive restart; no action is lost or applied twice; migration has verified backups and a tested rollback path; no unexpired history is silently removed.

## Required regression suites

- [ ] Existing raster, board, activity, codec, server, protocol, reset, challenge, and House server tests.
- [ ] Normal Battle golden behavior and existing replay expectations.
- [ ] New room model, matchmaking, lifecycle, authorization, vote, host-transfer, migration, and recovery tests.
- [ ] Existing load test in both binary and legacy modes, updated to select a room/mode where needed.
- [ ] Browser tests for lobby flows, invite failures, and scoped replay/heat-map behavior.
- [ ] Full test suite, syntax checks, and `git diff --check` before each implementation stage is considered complete.

## Implementation release gate

- [ ] Stage 1 security acceptance passes before private-room creation or invitation endpoints are enabled.
- [ ] Stage 2 backup/restore and migration dry-run acceptance passes before production data migration.
- [ ] Stage 3 room-isolation and protocol tests pass before public multiplayer rooms are exposed.
- [ ] Stage 7 crash, backup, and rollback acceptance passes before production cutover.
- [ ] User approval received before beginning Stage 1.
