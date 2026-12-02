/* Focused tests for the HSB activity-counting helper. */
const assert = require('assert');
const Activity = require('../public/activity.js');

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ok  ' + name); };

test('rebuild counts only successfully changed pixels for drawing and erasing', () => {
  const state = Activity.rebuild(8, [
    { tool: 'pen', pts: [[2, 3], [3, 3]], c: 1, f: 0, tm: 0 },
    { tool: 'pen', pts: [[2, 3]], c: 2, f: 0, tm: 0 },
    { tool: 'eraser', pts: [[3, 3]], c: 0, f: 0, tm: 0 },
  ]);
  assert.strictEqual(state.counts[3 * 8 + 2], 3);
  assert.strictEqual(state.counts[3 * 8 + 3], 2);
  assert.strictEqual(state.counts[0], 0);
  assert.strictEqual(state.nextN, 3);
});

test('undo and redo restore the board but do not add drawing activity', () => {
  const state = Activity.rebuild(8, [
    { tool: 'pen', pts: [[2, 3]], c: 1, f: 0, tm: 0 },
    { tool: 'undo', ref: 0 },
    { tool: 'redo', ref: 0 },
  ]);
  assert.strictEqual(state.counts[3 * 8 + 2], 1);
  assert.strictEqual(state.nextN, 3);
});

test('live drawing updates increment counts while undo and redo only advance the sequence', () => {
  const state = Activity.rebuild(8, []);
  assert.deepStrictEqual(Activity.applyLive(state, { n: 0, tool: 'line', idx: [10, 11] }),
    { status: 'applied', indices: [10, 11] });
  assert.deepStrictEqual(Activity.applyLive(state, { n: 1, tool: 'undo', idx: [10, 11] }),
    { status: 'applied', indices: [] });
  assert.deepStrictEqual(Activity.applyLive(state, { n: 2, tool: 'redo', idx: [10, 11] }),
    { status: 'applied', indices: [] });
  assert.strictEqual(state.counts[10], 1);
  assert.strictEqual(state.counts[11], 1);
});

test('queued live updates overlapping the fetched log are deduplicated', () => {
  const state = Activity.rebuild(8, [
    { tool: 'pen', pts: [[2, 3]], c: 1, f: 0, tm: 0 },
  ]);
  const queuedWhileLoading = [
    { n: 0, tool: 'pen', idx: [26] },
    { n: 1, tool: 'pen', idx: [26] },
  ];
  assert.strictEqual(Activity.applyLive(state, queuedWhileLoading[0]).status, 'duplicate');
  assert.strictEqual(Activity.applyLive(state, queuedWhileLoading[1]).status, 'applied');
  assert.strictEqual(Activity.applyLive(state, queuedWhileLoading[1]).status, 'duplicate');
  assert.strictEqual(state.counts[26], 2);
});

test('live sequence gaps are reported instead of silently skipping actions', () => {
  const state = Activity.rebuild(8, []);
  assert.strictEqual(Activity.applyLive(state, { n: 1, tool: 'pen', idx: [0] }).status, 'gap');
  assert.strictEqual(state.counts[0], 0);
});

test('HSB heat colours progress from blue through green and yellow to red', () => {
  assert.deepStrictEqual(Activity.colourForCount(1), [0, 0, 255]);
  assert.deepStrictEqual(Activity.colourForCount(4), [0, 255, 0]);
  assert.deepStrictEqual(Activity.colourForCount(8), [255, 255, 0]);
  assert.deepStrictEqual(Activity.colourForCount(16), [255, 0, 0]);
  assert.strictEqual(Activity.colourForCount(0), null);
});

console.log(`Passed ${passed} activity tests.`);
