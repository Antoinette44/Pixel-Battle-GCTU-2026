const { performance } = require('perf_hooks');
const PxCodec = require('../public/px-codec.js');

const iterations = Math.max(1, Math.min(5000, Number(process.argv[2]) || 200));
const makeEvent = (tool, count, options = {}) => {
  const idx = Array.from({ length: count }, (_, i) =>
    options.reverse ? count - i - 1 : (options.step || 1) * i);
  const event = {
    t: 'px', n: 12345, ts: 1700000000123, p: 'Benchmark Player', tm: 2, tool,
    idx, teams: idx.map((_, i) => options.eraser ? -1 : i % 4),
    sc: [4096, 3300, 2800, 1900],
  };
  if (options.perPixel) event.cols = idx.map((_, i) => i % 20);
  else event.c = options.eraser ? 0 : 11;
  return event;
};

const cases = [
  ['pen', makeEvent('pen', 1)],
  ['line', makeEvent('line', 100)],
  ['Smooth Line', makeEvent('smooth', 700, { perPixel: true })],
  ['eraser', makeEvent('eraser', 100, { eraser: true })],
  ['flood fill', makeEvent('fill', 1500)],
  ['undo/redo', makeEvent('undo', 700, { reverse: true, perPixel: true })],
  ['empty update', makeEvent('redo', 0, { perPixel: true })],
];

function averageMicros(fn, count) {
  const warmup = Math.min(20, count);
  for (let i = 0; i < warmup; i++) fn();
  const start = performance.now();
  for (let i = 0; i < count; i++) fn();
  return ((performance.now() - start) * 1000) / count;
}

console.log(`pxb-v1 benchmark (${iterations} iterations per operation)`);
console.log('Case          JSON B  Binary B  Saved   JSON enc us  Bin enc us  JSON dec us  Bin dec us');
for (const [label, event] of cases) {
  const json = JSON.stringify(event);
  const jsonBytes = Buffer.byteLength(json);
  const binary = PxCodec.encode(event);
  const binaryBytes = binary.byteLength;
  const saving = (100 * (jsonBytes - binaryBytes) / jsonBytes).toFixed(1) + '%';
  const jsonEncode = averageMicros(() => JSON.stringify(event), iterations);
  const binaryEncode = averageMicros(() => PxCodec.encode(event), iterations);
  const jsonDecode = averageMicros(() => JSON.parse(json), iterations);
  const binaryDecode = averageMicros(() => PxCodec.decode(binary, 128 * 128), iterations);
  console.log(
    `${label.padEnd(13)} ${String(jsonBytes).padStart(6)}  ${String(binaryBytes).padStart(8)}  ` +
    `${saving.padStart(6)}  ${jsonEncode.toFixed(2).padStart(11)}  ${binaryEncode.toFixed(2).padStart(10)}  ` +
    `${jsonDecode.toFixed(2).padStart(11)}  ${binaryDecode.toFixed(2).padStart(10)}`
  );
}
