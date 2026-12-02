const assert = require('assert');
const PxCodec = require('../public/px-codec.js');

const base = {
  t: 'px', n: 17, ts: 1700000000123, p: 'Pixel Player', tm: 2, tool: 'pen',
  c: 7, idx: [0, 16383, 91, 500], teams: [2, 1, -1, 3], sc: [24, 31, 29, 22],
};
const makeEvent = (overrides) => {
  const event = { ...base, ...overrides };
  for (const key of Object.keys(event)) if (event[key] === undefined) delete event[key];
  return event;
};

const events = [
  makeEvent({ idx: [128 * 20 + 20], teams: [0], tool: 'pen' }),
  makeEvent({ idx: [410, 411, 412, 413, 414, 415], teams: [1, 1, 1, 1, 1, 1], tool: 'line', c: 11 }),
  makeEvent({
    idx: [300, 299, 440, 302, 700], teams: [2, 2, 2, 2, 2], tool: 'smooth',
    c: 9, cols: [3, 5, 7, 9, 11],
  }),
  makeEvent({ idx: [300, 299, 440], teams: [-1, -1, -1], tool: 'eraser', c: 0 }),
  makeEvent({
    idx: Array.from({ length: 1500 }, (_, i) => i * 3),
    teams: Array(1500).fill(3), tool: 'fill', c: 13,
  }),
  makeEvent({
    idx: [1024, 1025, 1026], teams: [0, 1, -1], tool: 'undo',
    c: undefined, cols: [2, 19, 0],
  }),
  makeEvent({ idx: [], teams: [], tool: 'redo', c: undefined, cols: [] }),
  makeEvent({ idx: [], teams: [], tool: 'undo', c: undefined, cols: [], sc: undefined }),
];

for (const event of events) {
  const decoded = PxCodec.decode(PxCodec.encode(event));
  assert.deepStrictEqual(decoded, event);
}
console.log('  ok  pxb-v1 round-trips pen, line, Smooth Line, eraser, fill, undo, redo and empty updates');

assert.throws(() => PxCodec.encode(makeEvent({ teams: [0] })), /teams must match/);
assert.throws(() => PxCodec.encode(makeEvent({ idx: [12, 12], teams: [0, 0] })), /must be unique/);
assert.throws(() => PxCodec.encode(makeEvent({ tool: 'unknown' })), /unsupported/);
assert.throws(() => PxCodec.encode(makeEvent({
  idx: Array(PxCodec.LIMITS.maxPixelCount + 1).fill(1),
  teams: Array(PxCodec.LIMITS.maxPixelCount + 1).fill(0),
})), /pixel count/);
console.log('  ok  encoder rejects duplicate, unsupported and out-of-bounds event data');

const valid = PxCodec.encode(events[0]);
assert.throws(() => PxCodec.decode(valid.subarray(0, valid.length - 1)), /truncated/);
assert.throws(() => PxCodec.decode(Uint8Array.of(0x50, 0x42, 1, 1)), /truncated header/);
assert.throws(() => PxCodec.decode(Uint8Array.of(0x50, 0x42, 2, 1, 0)), /unsupported version/);
assert.throws(() => PxCodec.decode(Uint8Array.of(0x50, 0x42, 1, 2, 0)), /unsupported opcode/);
const reservedFlags = valid.slice();
reservedFlags[4] |= 0x80;
assert.throws(() => PxCodec.decode(reservedFlags), /reserved flags/);
assert.throws(() => PxCodec.decode(new Uint8Array(PxCodec.LIMITS.maxFrameBytes + 1)), /frame size/);
assert.throws(() => PxCodec.decode(valid, 100), /outside the board/);
assert.throws(() => PxCodec.decode(Uint8Array.from([...valid, 0])), /trailing bytes/);

const malformedUtf8 = valid.slice();
let nameOffset = 5;
const skipVarUint = (bytes, offset) => {
  while (bytes[offset++] & 0x80) {}
  return offset;
};
nameOffset = skipVarUint(malformedUtf8, nameOffset);
nameOffset = skipVarUint(malformedUtf8, nameOffset);
nameOffset++;
malformedUtf8[nameOffset] = 0xff;
assert.throws(() => PxCodec.decode(malformedUtf8), /valid UTF-8/);

const duplicateFrame = PxCodec.encode(makeEvent({
  idx: [100, 101], teams: [0, 0], tool: 'line', c: 4,
}));
let duplicateOffset = 5;
duplicateOffset = skipVarUint(duplicateFrame, duplicateOffset);
duplicateOffset = skipVarUint(duplicateFrame, duplicateOffset);
const duplicateNameLength = duplicateFrame[duplicateOffset++];
duplicateOffset += duplicateNameLength + 2 + 1;
duplicateOffset = skipVarUint(duplicateFrame, duplicateOffset);
duplicateOffset = skipVarUint(duplicateFrame, duplicateOffset);
duplicateFrame[duplicateOffset] = 0;
assert.throws(() => PxCodec.decode(duplicateFrame), /not unique/);
console.log('  ok  decoder rejects truncated, unsupported, oversized, malformed and out-of-board frames');
