# Pixel Battle documentation

These documents describe the implementation inspected on branch `main` at commit
`d73ab7c38e02add18b3749bcf5c9217163ac2e94`. They are based on the source and tests,
not solely on the project README.

## Reading order

1. [Project overview](PROJECT_OVERVIEW.md) - purpose, capabilities and status.
2. [Player guide](USER_GUIDE.md) - verified browser controls.
3. [Game modes](GAME_MODES.md) - Normal Battle and Build a House Challenge.
4. [System architecture](SYSTEM_ARCHITECTURE.md) - frontend, server and event flow.
5. [Graphics algorithms](GRAPHICS_ALGORITHMS.md) - implemented rasterizers.
6. [Multiplayer and networking](MULTIPLAYER_AND_NETWORKING.md) - WebSocket protocol and compatibility.
7. [Game state and persistence](GAME_STATE_AND_PERSISTENCE.md) - board state and files.
8. [Replay and activity](REPLAY_AND_ACTIVITY.md) - logs, time-lapse and heat map.
9. [Testing and performance](TESTING_AND_PERFORMANCE.md) - commands and observed results.
10. [Deployment and configuration](DEPLOYMENT_AND_CONFIGURATION.md) - local setup and Render manifest.

## Status labels

Every feature is described using one of these labels:

- **IMPLEMENTED** - verified in the current source, and where applicable covered by tests.
- **PARTIALLY IMPLEMENTED** - some behavior exists, but an explicitly described part is missing.
- **PLANNED** - present in the future architecture proposal, but not implemented in the inspected application.
- **NOT VERIFIED** - repository evidence or safe testing was insufficient to confirm it.

The existing [future room architecture](architecture.md) and
[implementation checklist](implementation-checklist.md) are preserved. They describe
proposed work, not the current game. Dynamic rooms and the online lobby are therefore
**PLANNED**, not current capabilities.

## Source of truth

For behavior, start with [`server.js`](../server.js), [`public/app.js`](../public/app.js),
and the shared modules under [`public/`](../public/). Tests are under [`tests/`](../tests/).
The top-level [README](../README.md) contains useful project information but has a few
out-of-date statements called out in these documents.
