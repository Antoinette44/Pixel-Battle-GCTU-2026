const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const Board = require('../public/board.js');
const Palette = require('../public/palette.js');
const PxCodec = require('../public/px-codec.js');

const PORT = 4200 + Math.floor(Math.random() * 1500);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-pxb-v1-'));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function get(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:${PORT}${urlPath}`, response => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    }).on('error', reject);
  });
}

function createClient(name, team, binary) {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const client = { ws, messages: [], error: null, seq: 0, name, binary };
  ws.on('message', (data, isBinary) => {
    try {
      const event = isBinary ? PxCodec.decode(data, 128 * 128) : JSON.parse(data.toString());
      client.messages.push({ event, isBinary });
    } catch (error) {
      client.error = error;
    }
  });
  ws.on('error', error => { client.error = error; });
  client.open = new Promise((resolve, reject) => {
    ws.once('open', () => {
      ws.send(JSON.stringify({
        t: 'hello', id: `pxb-${name}-${Math.random().toString(16).slice(2)}`,
        name, team, ...(binary ? { pxBinary: 1 } : {}),
      }));
      resolve();
    });
    ws.once('error', reject);
  });
  return client;
}

async function take(client, predicate, timeout = 4000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (client.error) throw client.error;
    const index = client.messages.findIndex(item => predicate(item.event, item.isBinary));
    if (index >= 0) return client.messages.splice(index, 1)[0];
    await sleep(5);
  }
  const queued = client.messages.map(item => `${item.event.t}:${item.event.n ?? item.event.seq ?? ''}`).join(',');
  throw new Error(`Timed out waiting for a message from ${client.name} (queued: ${queued || 'none'}, readyState: ${client.ws.readyState})`);
}

function closeClient(client) {
  return new Promise(resolve => {
    if (!client || client.ws.readyState === WebSocket.CLOSED) return resolve();
    client.ws.once('close', resolve);
    client.ws.close();
  });
}

(async () => {
  let server;
  const clients = [];
  try {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: {
        ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
        CANVAS_SIZE: '128', COOLDOWN_MS: '0', ZONES: '0',
      },
      stdio: 'ignore',
    });
    let ready = false;
    for (let attempt = 0; attempt < 80 && !ready; attempt++) {
      try { ready = (await get('/health')).status === 200; }
      catch (_) { await sleep(50); }
    }
    assert(ready, 'server did not become ready');

    const binary = createClient('Binary', 0, true);
    const legacy = createClient('Legacy', 1, false);
    clients.push(binary, legacy);
    await Promise.all([binary.open, legacy.open]);
    const binaryInit = await take(binary, event => event.t === 'init');
    const legacyInit = await take(legacy, event => event.t === 'init');
    await take(binary, event => event.t === 'pxBinary' && event.version === 1);
    assert.strictEqual(binaryInit.isBinary, false);
    assert.strictEqual(legacyInit.isBinary, false);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(binaryInit.event, 'pxBinary'), false);
    assert.strictEqual(legacy.messages.some(item => item.event.t === 'pxBinary'), false);

    const recipients = [binary, legacy];
    let nextN = binaryInit.event.actions;
    async function action(sender, action, tool) {
      const seq = ++sender.seq;
      sender.ws.send(JSON.stringify({ t: 'act', seq, ...action }));
      const updates = await Promise.all(recipients.map(client =>
        take(client, event => event.t === 'px' && event.n === nextN)));
      const response = await take(sender, event => event.seq === seq && (event.t === 'ok' || event.t === 'rej'));
      assert.strictEqual(response.event.t, 'ok', `${tool} action should be accepted: ${response.event.reason || ''}`);
      assert.strictEqual(updates[0].isBinary, true, 'negotiated clients must receive binary px updates');
      assert.strictEqual(updates[1].isBinary, false, 'legacy clients must receive JSON px updates');
      assert.deepStrictEqual(updates[0].event, updates[1].event);
      assert.strictEqual(updates[0].event.tool, tool);
      assert.strictEqual(updates[0].event.n, nextN);
      nextN++;
      return updates[0].event;
    }

    async function history(sender, type, responseType) {
      const seq = ++sender.seq;
      sender.ws.send(JSON.stringify({ t: type, seq }));
      const updates = await Promise.all(recipients.map(client =>
        take(client, event => event.t === 'px' && event.n === nextN)));
      const response = await take(sender, event => event.seq === seq && event.t === responseType);
      assert.strictEqual(updates[0].isBinary, true);
      assert.strictEqual(updates[1].isBinary, false);
      assert.deepStrictEqual(updates[0].event, updates[1].event);
      assert.strictEqual(updates[0].event.tool, type);
      assert.strictEqual(updates[0].event.n, nextN);
      nextN++;
      return updates[0].event;
    }

    await action(binary, { tool: 'pen', pts: [[20, 20]], c: 5, f: 0 }, 'pen');
    await action(legacy, { tool: 'line', pts: [[30, 30], [35, 30]], c: 6, f: 0 }, 'line');
    const smooth = await action(binary, { tool: 'smooth', pts: [[18, 20], [22, 20]], c: 9, f: 0 }, 'smooth');
    assert(Array.isArray(smooth.cols) && smooth.cols.length === smooth.idx.length);
    await action(legacy, { tool: 'eraser', pts: [[30, 30]], c: 0, f: 0 }, 'eraser');
    const undo = await history(binary, 'undo', 'undone');
    assert(Array.isArray(undo.cols) && undo.cols.length === undo.idx.length);
    await sleep(520);
    await history(binary, 'redo', 'redone');

    for (const pts of [
      [[40, 40], [44, 40]],
      [[44, 40], [44, 44]],
      [[44, 44], [40, 44]],
      [[40, 44], [40, 40]],
    ]) await action(legacy, { tool: 'line', pts, c: 3, f: 0 }, 'line');
    const fill = await action(binary, { tool: 'fill', pts: [[42, 42]], c: 12, f: 0 }, 'fill');
    assert(fill.idx.length > 1, 'flood fill should produce a multi-pixel delta');

    await action(binary, { tool: 'pen', pts: [[60, 60]], c: 4, f: 0 }, 'pen');
    await action(legacy, { tool: 'pen', pts: [[60, 60]], c: 6, f: 0 }, 'pen');
    await sleep(520);
    const emptyUndo = await history(binary, 'undo', 'undone');
    assert.deepStrictEqual(emptyUndo.idx, []);
    assert.deepStrictEqual(emptyUndo.teams, []);
    assert.deepStrictEqual(emptyUndo.cols, []);

    const replayResponse = await get('/api/log');
    assert.strictEqual(replayResponse.status, 200);
    const replay = JSON.parse(replayResponse.body);
    const board = Board.create(replay.size, replay.size, Palette.BG);
    replay.log.forEach((entry, index) => {
      const result = Board.apply(board, entry, index);
      assert(!result.error, result.error);
    });
    const late = createClient('Snapshot', 2, true);
    clients.push(late);
    await late.open;
    const snapshot = await take(late, event => event.t === 'init');
    await take(late, event => event.t === 'pxBinary' && event.version === 1);
    assert.strictEqual(snapshot.event.actions, replay.log.length);
    assert.strictEqual(snapshot.event.grid, Array.from(board.fb.data, value => value.toString(36)).join(''));
    assert.strictEqual(snapshot.event.teams, Array.from(board.teams, value => (value + 1).toString(36)).join(''));
    assert.deepStrictEqual(snapshot.event.scores, Palette.TEAMS.map(team =>
      board.teams.reduce((total, owner) => total + (owner === team.id ? 1 : 0), 0)));

    console.log('  ok  pxb-v1 mixed-version delivery, action ordering, drawing tools, history and snapshot replay');
  } finally {
    await Promise.all(clients.map(closeClient));
    if (server && !server.killed) server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch(error => {
  console.error('FAIL', error);
  process.exitCode = 1;
});
