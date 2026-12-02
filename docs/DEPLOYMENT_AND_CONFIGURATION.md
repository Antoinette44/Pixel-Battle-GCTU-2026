# Deployment and configuration

## Requirements and local startup

**IMPLEMENTED** - `package.json` requires Node.js 18 or later and lists `ws` as a
runtime dependency. Start locally with:

```text
npm ci
npm start
```

The server listens on `0.0.0.0`. The actual default port is 4000, despite a stale
comment near the top of `server.js` that says 3000. Browse to
`http://localhost:4000`. Set `PORT` to change it. `npm run dev` uses nodemon.

## Environment configuration

| Variable | Default / behavior |
|---|---|
| `PORT` | `4000`; integer 1-65535. |
| `CANVAS_SIZE` | `128`; integer at least 128. |
| `COOLDOWN_MS` | `5000`; non-negative integer. |
| `DATA_DIR` | Repository-local `data` directory; holds action log and result files. |
| `ADMIN_KEY` | Empty by default. When configured, host commands require it. |
| `ZONES` | Team zones enabled unless the value is exactly `0`. |
| `CHALLENGE_SECS` | Positive value or default 300 seconds; challenge starts clamp supplied duration to 5-3600 seconds. |
| `NODE_ENV` | Used by deployment configuration to select production behavior/log output. |

Do not put real secrets in documentation or commit them. `.gitignore` excludes
`.env` files and local data directories.

## HTTP endpoints and health

- `GET /` and other public file paths serve assets from `public/`.
- `GET /api/log` returns the current global action log and board size as JSON.
- `GET /health` returns success unless action-log storage has failed, in which case
  it returns an error status.
- `GET`/`HEAD` are the only accepted HTTP methods. Legacy `/admin/start` and
  `/admin/reset` paths return 404; host controls use authenticated WebSocket
  messages.

## Render configuration

[`render.yaml`](../render.yaml) declares one Node web service named `pixel-battle`,
uses `npm ci` and `npm start`, and checks `/health`. It sets `DATA_DIR` to
`/var/data`, generates an `ADMIN_KEY` through the platform, and declares a 1 GB
persistent disk mounted at `/var/data`. The manifest's comment notes that persistent
disks require a paid Render instance. The top-level README names a live Render URL,
but this task did not contact or verify that deployment.

## Operational limitations

**PARTIALLY IMPLEMENTED** - The deployment manifest provides one service and
persistent storage, but the game is a single Node.js process with in-memory global
state. There is no database, multi-instance coordination, room recovery, automated
backup/restore workflow or retention policy in this repository. A disk-backed action
log allows board reconstruction at startup; active challenge timer/player connection
state does not survive process restart.

`/api/log` is public and global. Before exposing private rooms, invitations or
room-scoped history, implement and test the authorization and isolation safeguards
specified in the future architecture documents.
