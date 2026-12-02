/* px-codec.js - shared, bounded codec for pxb-v1 pixel-update messages. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PxCodec = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAGIC = [0x50, 0x42];
  const VERSION = 1, OPCODE_PX = 1;
  const FLAG_COLOUR = 1, FLAG_COLOURS = 2, FLAG_SCORES = 4;
  const MAX_FRAME_BYTES = 64 * 1024, MAX_PIXEL_COUNT = 1500, MAX_INDEX = 0xffffffff, MAX_NAME_BYTES = 64;
  const MAX_SAFE = Number.MAX_SAFE_INTEGER;
  const TOOLS = ['pen', 'line', 'smooth', 'dda', 'circle', 'polygon', 'fill', 'eraser', 'undo', 'redo'];
  const TOOL_TO_CODE = new Map(TOOLS.map((tool, i) => [tool, i]));
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder('utf-8', { fatal: true });

  function fail(message) { throw new Error(`Invalid pxb-v1 frame: ${message}`); }

  function isSafeUint(value) {
    return Number.isSafeInteger(value) && value >= 0;
  }

  function validateEvent(event) {
    if (!event || typeof event !== 'object' || event.t !== 'px') throw new TypeError('Expected a px event');
    if (!isSafeUint(event.n) || !isSafeUint(event.ts)) throw new TypeError('px n and ts must be non-negative safe integers');
    if (typeof event.p !== 'string') throw new TypeError('px player name must be a string');
    const nameBytes = textEncoder.encode(event.p);
    if (nameBytes.length > MAX_NAME_BYTES) throw new RangeError('px player name is too long');
    if (!Number.isInteger(event.tm) || event.tm < 0 || event.tm > 3) throw new RangeError('px team is invalid');
    const toolCode = TOOL_TO_CODE.get(event.tool);
    if (toolCode === undefined) throw new TypeError('px tool is unsupported');
    if (!Array.isArray(event.idx) || event.idx.length > MAX_PIXEL_COUNT)
      throw new RangeError('px pixel count is invalid');
    if (!Array.isArray(event.teams) || event.teams.length !== event.idx.length)
      throw new TypeError('px teams must match the pixel count');
    const hasColour = event.c !== undefined;
    const hasColours = event.cols !== undefined;
    const hasScores = event.sc !== undefined;
    if (hasColour && (!Number.isInteger(event.c) || event.c < 0 || event.c > 19))
      throw new RangeError('px colour is invalid');
    if (hasColours && (!Array.isArray(event.cols) || event.cols.length !== event.idx.length ||
        event.cols.some(colour => !Number.isInteger(colour) || colour < 0 || colour > 19)))
      throw new RangeError('px per-pixel colours are invalid');
    if (event.idx.length && !hasColour && !hasColours)
      throw new TypeError('px pixel colours are missing');
    if (hasScores && (!Array.isArray(event.sc) || event.sc.length !== 4 || !event.sc.every(isSafeUint)))
      throw new TypeError('px scores are invalid');

    const seen = new Set();
    for (let k = 0; k < event.idx.length; k++) {
      const index = event.idx[k], team = event.teams[k];
      if (!Number.isInteger(index) || index < 0 || index > MAX_INDEX)
        throw new RangeError('px pixel index is invalid');
      if (seen.has(index)) throw new TypeError('px pixel indices must be unique');
      seen.add(index);
      if (!Number.isInteger(team) || team < -1 || team > 3)
        throw new RangeError('px pixel team is invalid');
    }

    return { nameBytes, toolCode, hasColour, hasColours, hasScores };
  }

  function writeVarUint(bytes, value) {
    if (!isSafeUint(value)) throw new RangeError('varuint is outside the safe integer range');
    while (value >= 128) {
      const digit = value % 128;
      bytes.push(digit | 0x80);
      value = Math.floor(value / 128);
    }
    bytes.push(value);
  }

  function writePacked(bytes, values, bits) {
    const start = bytes.length, byteCount = Math.ceil(values.length * bits / 8);
    for (let i = 0; i < byteCount; i++) bytes.push(0);
    for (let i = 0; i < values.length; i++) {
      const value = values[i], bitStart = i * bits;
      for (let bit = 0; bit < bits; bit++) {
        if (value & (1 << bit)) {
          const position = bitStart + bit;
          bytes[start + (position >> 3)] |= 1 << (position & 7);
        }
      }
    }
  }

  function encode(event) {
    const meta = validateEvent(event), bytes = [];
    let flags = (meta.hasColour ? FLAG_COLOUR : 0) |
      (meta.hasColours ? FLAG_COLOURS : 0) |
      (meta.hasScores ? FLAG_SCORES : 0);
    bytes.push(...MAGIC, VERSION, OPCODE_PX, flags);
    writeVarUint(bytes, event.n);
    writeVarUint(bytes, event.ts);
    writeVarUint(bytes, meta.nameBytes.length);
    for (const byte of meta.nameBytes) bytes.push(byte);
    bytes.push(event.tm, meta.toolCode);
    if (meta.hasColour) bytes.push(event.c);
    writeVarUint(bytes, event.idx.length);

    let previous = 0;
    for (const index of event.idx) {
      const delta = index - previous;
      const zigzag = delta >= 0 ? delta * 2 : -delta * 2 - 1;
      writeVarUint(bytes, zigzag);
      previous = index;
    }
    writePacked(bytes, event.teams.map(team => team + 1), 3);
    if (meta.hasColours) writePacked(bytes, event.cols, 5);
    if (meta.hasScores) for (const score of event.sc) writeVarUint(bytes, score);

    if (bytes.length > MAX_FRAME_BYTES) throw new RangeError('pxb-v1 frame exceeds the maximum size');
    return Uint8Array.from(bytes);
  }

  function asBytes(input) {
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input))
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    throw new TypeError('pxb-v1 input must be an ArrayBuffer or byte view');
  }

  function readVarUint(state) {
    let value = 0, factor = 1;
    for (let byteIndex = 0; byteIndex < 8; byteIndex++) {
      if (state.offset >= state.bytes.length) fail('truncated varuint');
      const byte = state.bytes[state.offset++], digit = byte & 0x7f;
      if (digit && factor > (MAX_SAFE - value) / digit) fail('varuint exceeds the safe integer range');
      value += digit * factor;
      if (!(byte & 0x80)) {
        if (byteIndex && digit === 0) fail('non-canonical varuint');
        return value;
      }
      factor *= 128;
    }
    fail('varuint is too long');
  }

  function readByte(state) {
    if (state.offset >= state.bytes.length) fail('truncated frame');
    return state.bytes[state.offset++];
  }

  function readPacked(state, count, bits, maximum) {
    const byteCount = Math.ceil(count * bits / 8);
    if (state.offset + byteCount > state.bytes.length) fail('truncated packed pixel data');
    const values = new Array(count), start = state.offset;
    for (let i = 0; i < count; i++) {
      let value = 0;
      const bitStart = i * bits;
      for (let bit = 0; bit < bits; bit++) {
        const position = bitStart + bit;
        if (state.bytes[start + (position >> 3)] & (1 << (position & 7)))
          value |= 1 << bit;
      }
      if (value > maximum) fail('packed pixel value is out of range');
      values[i] = value;
    }
    const usedBits = count * bits, remainder = usedBits & 7;
    if (remainder && byteCount) {
      const unusedMask = 0xff ^ ((1 << remainder) - 1);
      if (state.bytes[start + byteCount - 1] & unusedMask) fail('non-zero packed padding');
    }
    state.offset += byteCount;
    return values;
  }

  function decode(input, maxIndexExclusive) {
    const bytes = asBytes(input);
    if (!bytes.length || bytes.length > MAX_FRAME_BYTES) fail('frame size is invalid');
    if (bytes.length < 5) fail('truncated header');
    if (bytes[0] !== MAGIC[0] || bytes[1] !== MAGIC[1]) fail('bad magic');
    if (bytes[2] !== VERSION) fail('unsupported version');
    if (bytes[3] !== OPCODE_PX) fail('unsupported opcode');

    const state = { bytes, offset: 4 };
    const flags = readByte(state);
    if (flags & ~(FLAG_COLOUR | FLAG_COLOURS | FLAG_SCORES)) fail('reserved flags are set');
    const hasColour = !!(flags & FLAG_COLOUR), hasColours = !!(flags & FLAG_COLOURS);
    const hasScores = !!(flags & FLAG_SCORES);
    const n = readVarUint(state), ts = readVarUint(state);
    const nameLength = readVarUint(state);
    if (nameLength > MAX_NAME_BYTES || state.offset + nameLength > bytes.length)
      fail('player name length is invalid');
    let p;
    try { p = textDecoder.decode(bytes.subarray(state.offset, state.offset + nameLength)); }
    catch (_) { fail('player name is not valid UTF-8'); }
    state.offset += nameLength;

    const tm = readByte(state), toolCode = readByte(state);
    if (tm > 3) fail('team is invalid');
    if (toolCode >= TOOLS.length) fail('tool is unsupported');
    const event = { t: 'px', n, ts, p, tm, tool: TOOLS[toolCode] };
    if (hasColour) {
      event.c = readByte(state);
      if (event.c > 19) fail('colour is out of range');
    }

    const count = readVarUint(state);
    if (count > MAX_PIXEL_COUNT) fail('pixel count exceeds the limit');
    if (count && !hasColour && !hasColours) fail('pixel colours are missing');
    const idx = new Array(count), seen = new Set();
    let previous = 0;
    for (let k = 0; k < count; k++) {
      const zigzag = readVarUint(state);
      const delta = zigzag % 2 ? -(zigzag + 1) / 2 : zigzag / 2;
      const index = previous + delta;
      if (!Number.isSafeInteger(index) || index < 0 || index > MAX_INDEX)
        fail('pixel index is out of range');
      if (maxIndexExclusive !== undefined &&
          (!Number.isSafeInteger(maxIndexExclusive) || maxIndexExclusive < 1 || index >= maxIndexExclusive))
        fail('pixel index is outside the board');
      if (seen.has(index)) fail('pixel indices are not unique');
      seen.add(index);
      idx[k] = index;
      previous = index;
    }
    const teams = readPacked(state, count, 3, 4).map(value => value - 1);
    event.idx = idx;
    event.teams = teams;
    if (hasColours) event.cols = readPacked(state, count, 5, 19);
    if (hasScores) {
      event.sc = [];
      for (let team = 0; team < 4; team++) event.sc.push(readVarUint(state));
    }
    if (state.offset !== bytes.length) fail('trailing bytes');
    return event;
  }

  return { encode, decode, LIMITS: Object.freeze({ maxFrameBytes: MAX_FRAME_BYTES, maxPixelCount: MAX_PIXEL_COUNT }) };
});
