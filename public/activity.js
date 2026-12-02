/* activity.js - counts pixels changed by drawing actions without changing the live board. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./board.js'), require('./palette.js'));
  else root.Activity = factory(root.Board, root.Palette);
})(typeof self !== 'undefined' ? self : this, function (Board, Palette) {
  const isHistoryAction = (tool) => tool === 'undo' || tool === 'redo';

  function rebuild(size, log) {
    if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('Board size must be a positive integer');
    if (!Array.isArray(log)) throw new TypeError('Action log must be an array');
    const board = Board.create(size, size, Palette.BG);
    const counts = new Uint32Array(size * size);
    for (let n = 0; n < log.length; n++) {
      const entry = log[n];
      const result = Board.apply(board, entry, n);
      if (result.error) throw new Error(`Could not replay action ${n}: ${result.error}`);
      if (!isHistoryAction(entry.tool)) {
        for (const [i] of result.changes) {
          if (counts[i] < 0xffffffff) counts[i]++;
        }
      }
    }
    return { size, counts, nextN: log.length };
  }

  function applyLive(state, message) {
    if (!Number.isSafeInteger(message.n) || message.n < 0 || !Array.isArray(message.idx))
      throw new TypeError('Live action update is invalid');
    if (message.n < state.nextN) return { status: 'duplicate', indices: [] };
    if (message.n > state.nextN) return { status: 'gap', indices: [] };

    const indices = [];
    if (!isHistoryAction(message.tool)) {
      for (const i of message.idx) {
        if (!Number.isInteger(i) || i < 0 || i >= state.counts.length)
          throw new RangeError('Live action pixel is outside the board');
        if (state.counts[i] < 0xffffffff) state.counts[i]++;
        indices.push(i);
      }
    }
    state.nextN++;
    return { status: 'applied', indices };
  }

  function colourForCount(count) {
    if (!Number.isFinite(count) || count <= 0) return null;
    const hue = 240 * (1 - Math.min(1, Math.log2(count) / 4));
    return Palette.hsbToRgb(hue, 100, 100);
  }

  return { rebuild, applyLive, colourForCount };
});
