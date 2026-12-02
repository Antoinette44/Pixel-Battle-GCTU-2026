# Testing and performance

## Test results for this repository snapshot

The branch and commit tested were `main` and
`d73ab7c38e02add18b3749bcf5c9217163ac2e94`.

### Configured suite

**PASS** - `npm test` exited with code 0. The package script runs these eight files:

- `raster.test.js` - 15 tests.
- `board.test.js` - 13 tests.
- `activity.test.js` - 6 tests.
- `px-codec.test.js`.
- `server.test.js`.
- `px-protocol.test.js`.
- `reset.test.js`.
- `challenge.test.js`.

The runner's output confirmed all listed test groups completed successfully.

### Additional JavaScript tests

**PASS** - Ran the JavaScript test files omitted from `npm test`:

- `dda.test.js` - 9 DDA tests passed.
- `eraser-server.test.js` - 4 scenarios passed.
- `eraser.test.js` - 4 tests passed.
- `house-server.test.js` - all scenarios passed.
- `house.test.js` - 12 evaluator tests passed.
- `normal_battle_golden.test.js` - golden transcript passed.

**NOT RUN** - `tests/browser_test.py` was not run. Inspection showed it uses fixed
port 3377 and writes screenshots into the existing `docs/screenshots/` directory;
running it could overwrite existing evidence. No screenshot backup or test isolation
was created because this is documentation-only work.

### Syntax and whitespace checks

**PASS** - `node --check` was run on JavaScript source, scripts, tests and library
files; all checked files parsed successfully.

**PASS** - `git diff --check` completed without whitespace errors for tracked
changes. Because these documentation files were untracked in the inspected worktree,
that command does not include them; a separate trailing-whitespace scan covered all
13 Markdown files and found none.

## Codec benchmark

**PASS** - `npm run benchmark:px` ran 200 iterations per operation. The following
are the actual values printed by this environment; times are microseconds per
operation and are not portable performance guarantees.

| Case | JSON bytes | Binary bytes | Size saved | JSON encode us | Binary encode us | JSON decode us | Binary decode us |
|---|---:|---:|---:|---:|---:|---:|---:|
| Pen | 138 | 44 | 68.1% | 1.33 | 16.09 | 2.01 | 13.39 |
| Line | 625 | 180 | 71.2% | 2.60 | 36.67 | 5.28 | 34.18 |
| Smooth Line | 5979 | 1443 | 75.9% | 36.29 | 164.73 | 40.01 | 144.29 |
| Eraser | 726 | 180 | 75.2% | 12.15 | 25.89 | 7.75 | 22.53 |
| Flood fill | 9525 | 2106 | 77.9% | 33.68 | 322.79 | 83.93 | 188.51 |
| Undo/redo | 5977 | 1444 | 75.8% | 37.95 | 187.84 | 52.70 | 126.36 |
| Empty update | 140 | 41 | 70.7% | 0.81 | 5.01 | 1.41 | 1.46 |

Binary frames were smaller in these benchmark cases. The benchmark implementation's
binary encoding/decoding was slower for most reported operations on this run. This
microbenchmark excludes socket transport, browser rendering and real network
conditions.

## Local WebSocket load tests

**PASS** - Both modes ran against an isolated server bound to `127.0.0.1:41876`
with a unique temporary `DATA_DIR`. The temporary data directory was removed after
the tests. No public deployment was contacted.

**Binary command:** `node scripts/load-test.js 8 6 binary`

- Connections: 8 successful, 0 failed.
- Binary negotiation: 8 confirmed, 0 failed.
- Pixel updates: 128 binary, 0 JSON; all 8 negotiated clients received binary deltas.
- Actions: 16 sent, 16 accepted, 0 rejected/timeouts/send errors.
- Disconnections: 8 total, 0 unexpected.
- Connection p50/p95/max: 55.3/67.8/67.8 ms.
- Action response p50/p95/max: 5.2/16.0/16.0 ms.
- Broadcast delivery p50/p95/max: 4.0/14.0/17.0 ms.

**Legacy command:** `node scripts/load-test.js 8 6 legacy`

- Connections: 8 successful, 0 failed.
- Pixel updates: 0 binary, 128 JSON.
- Actions: 16 sent, 16 accepted, 0 rejected/timeouts/send errors.
- Disconnections: 8 total, 0 unexpected.
- Connection p50/p95/max: 70.0/99.1/99.1 ms.
- Action response p50/p95/max: 3.6/8.8/8.8 ms.
- Broadcast delivery p50/p95/max: 2.0/5.0/6.0 ms.

These are simulated clients on one local machine, over a short low-player-count run.
They do not establish equivalent performance on real devices, under 50-player
traffic, or across internet connections.

## Test coverage and discrepancies

`npm test` does not run every file in `tests/`. The additional tests above are
standalone. The README lists standalone DDA and House/golden test commands; those
refer to existing test files but are not part of `npm test`. The README's
`npm run loadtest` uses `tools/loadtest.js`, while the protocol-aware,
loopback-guarded tester is `scripts/load-test.js`.

`tests/browser_test.py` was not executed, so browser automation behavior is not
verified by this report. Local load-test results are not production benchmarks.
