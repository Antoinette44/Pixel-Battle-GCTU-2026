/* Local WebSocket load test for Pixel Battle.
   Usage: node scripts/load-test.js [players=50] [seconds=30] [binary|legacy]
   Env:   PIXEL_BATTLE_URL=ws://localhost:4000 (loopback only)
   The test writes drawing actions to its target server. Use an isolated DATA_DIR
   if you do not want to change the board/log of an existing local game. */
'use strict';

const WebSocket = require('ws');
const { randomUUID } = require('crypto');
const { performance } = require('perf_hooks');
const PxCodec = require('../public/px-codec.js');

const DEFAULT_URL = 'ws://localhost:4000';
const CONNECT_TIMEOUT_MS = 10000;
const NEGOTIATION_TIMEOUT_MS = 5000;
const RESPONSE_TIMEOUT_MS = 15000;
const CLOSE_TIMEOUT_MS = 5000;
const MAX_TIMING_SAMPLES = 20000;
const MAX_PLAYERS = 1000;
const MAX_SECONDS = 3600;

function positiveInteger(value, fallback, label, max) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`${label} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max)
    throw new Error(`${label} must be between 1 and ${max}`);
  return parsed;
}

function readOptions() {
  const args = process.argv.slice(2);
  if (args.length > 3) throw new Error('Usage: node scripts/load-test.js [players=50] [seconds=30] [binary|legacy]');
  const players = positiveInteger(args[0], 50, 'Players', MAX_PLAYERS);
  const seconds = positiveInteger(args[1], 30, 'Duration', MAX_SECONDS);
  const protocol = args[2] === undefined ? 'binary' : args[2].toLowerCase();
  if (protocol !== 'binary' && protocol !== 'legacy')
    throw new Error('Protocol must be "binary" or "legacy"');
  const target = new URL(process.env.PIXEL_BATTLE_URL || DEFAULT_URL);
  const hostname = target.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (target.protocol !== 'ws:' && target.protocol !== 'wss:')
    throw new Error('PIXEL_BATTLE_URL must use ws:// or wss://');
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname))
    throw new Error('For safety, the load test only connects to localhost or a loopback IP');
  if (target.username || target.password)
    throw new Error('Credentials are not supported in PIXEL_BATTLE_URL');
  return { players, seconds, protocol, target: target.toString() };
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const randomInt = (max) => Math.floor(Math.random() * max);
const randomBetween = (min, max) => min + randomInt(max - min + 1);
const timingSamples = () => ({ total: 0, values: [] });
function recordTiming(samples, value) {
  samples.total++;
  if (samples.values.length < MAX_TIMING_SAMPLES) samples.values.push(value);
  else {
    const index = randomInt(samples.total);
    if (index < MAX_TIMING_SAMPLES) samples.values[index] = value;
  }
}

function createMetrics() {
  return {
    connectionsSucceeded: 0,
    connectionsFailed: 0,
    disconnections: 0,
    unexpectedDisconnections: 0,
    binaryNegotiationsSucceeded: 0,
    binaryNegotiationsFailed: 0,
    binaryNegotiationFailureDetails: [],
    binaryClientsWithoutBinaryUpdates: 0,
    pixelUpdatesBinary: 0,
    pixelUpdatesJson: 0,
    binaryClientJsonPixelUpdates: 0,
    unnegotiatedBinaryPixelUpdates: 0,
    invalidBinaryFrames: 0,
    actionsSent: 0,
    actionsAccepted: 0,
    actionsRejected: 0,
    actionTimeouts: 0,
    sendErrors: 0,
    connectionTimes: timingSamples(),
    actionResponseTimes: timingSamples(),
    broadcastTimes: timingSamples(),
    actionsPendingAtShutdown: 0,
  };
}

function createClient(index, target, metrics, runState, protocol) {
  let resolveReady, resolveClosed;
  const client = {
    index,
    team: index % 4,
    id: randomUUID(),
    seq: 0,
    size: 128,
    initialized: false,
    failed: false,
    readyResolved: false,
    binaryRequested: protocol === 'binary',
    binaryNegotiated: false,
    negotiationFailed: false,
    binaryPixelUpdates: 0,
    jsonPixelUpdates: 0,
    pendingAction: null,
    actionTimer: null,
    responseTimer: null,
    negotiationTimer: null,
    ready: new Promise(resolve => { resolveReady = resolve; }),
    closed: new Promise(resolve => { resolveClosed = resolve; }),
  };
  const connectStarted = performance.now();
  const ws = new WebSocket(target);
  client.ws = ws;

  function resolveWhenReady() {
    if (client.readyResolved) return;
    if (!client.failed && (!client.initialized ||
        (client.binaryRequested && !client.binaryNegotiated && !client.negotiationFailed))) return;
    client.readyResolved = true;
    resolveReady();
  }

  function failBinaryNegotiation(reason) {
    if (!client.binaryRequested || client.binaryNegotiated || client.negotiationFailed) return;
    client.negotiationFailed = true;
    metrics.binaryNegotiationsFailed++;
    metrics.binaryNegotiationFailureDetails.push({ client: `LoadBot${index}`, reason });
    clearTimeout(client.negotiationTimer);
    resolveWhenReady();
  }

  function failBeforeInit() {
    if (client.initialized || client.failed) return;
    client.failed = true;
    metrics.connectionsFailed++;
    failBinaryNegotiation('connection failed before init/confirmation');
    resolveWhenReady();
  }

  ws.on('open', () => {
    if (runState.stopping) {
      ws.close(1000, 'Load test stopping');
      return;
    }
    ws.send(JSON.stringify({
      t: 'hello',
      id: client.id,
      name: `LoadBot${index}`,
      team: client.team,
      teamChoice: client.team,
      ...(client.binaryRequested ? { pxBinary: 1 } : {}),
    }), (error) => {
      if (error) failBeforeInit();
    });
  });

  const connectTimer = setTimeout(() => {
    if (!client.initialized) {
      failBeforeInit();
      ws.terminate();
    }
  }, CONNECT_TIMEOUT_MS);

  ws.on('message', (data, isBinary) => {
    let message;
    if (isBinary) {
      try { message = PxCodec.decode(data, client.size * client.size); }
      catch (_) {
        metrics.invalidBinaryFrames++;
        return;
      }
    } else {
      try { message = JSON.parse(data.toString()); }
      catch (_) { return; }
    }
    if (!message || typeof message !== 'object') return;

    if (message.t === 'pxBinary') {
      if (!client.binaryRequested) return;
      if (message.version !== 1) {
        failBinaryNegotiation(`server confirmed unsupported version ${String(message.version)}`);
        return;
      }
      if (!client.binaryNegotiated) {
        client.binaryNegotiated = true;
        metrics.binaryNegotiationsSucceeded++;
        clearTimeout(client.negotiationTimer);
        resolveWhenReady();
      }
      return;
    }

    if (message.t === 'init' && !client.initialized && !client.failed) {
      client.initialized = true;
      client.size = message.size;
      clearTimeout(connectTimer);
      metrics.connectionsSucceeded++;
      recordTiming(metrics.connectionTimes, performance.now() - connectStarted);
      if (client.binaryRequested && !client.binaryNegotiated && !client.negotiationFailed) {
        client.negotiationTimer = setTimeout(() => {
          failBinaryNegotiation('timed out waiting for pxBinary version 1 confirmation');
        }, NEGOTIATION_TIMEOUT_MS);
      }
      resolveWhenReady();
      return;
    }

    if (message.t === 'px' && Number.isFinite(message.ts)) {
      if (isBinary) {
        metrics.pixelUpdatesBinary++;
        client.binaryPixelUpdates++;
        if (!client.binaryNegotiated) metrics.unnegotiatedBinaryPixelUpdates++;
      } else {
        metrics.pixelUpdatesJson++;
        client.jsonPixelUpdates++;
        if (client.binaryNegotiated) metrics.binaryClientJsonPixelUpdates++;
      }
      const delay = Date.now() - message.ts;
      if (delay >= 0) recordTiming(metrics.broadcastTimes, delay);
    }

    if ((message.t !== 'ok' && message.t !== 'rej') ||
        !client.pendingAction || message.seq !== client.pendingAction.seq) return;

    clearTimeout(client.responseTimer);
    recordTiming(metrics.actionResponseTimes, performance.now() - client.pendingAction.sentAt);
    if (message.t === 'ok') metrics.actionsAccepted++;
    else metrics.actionsRejected++;
    client.pendingAction = null;
    if (runState.running) {
      const wait = Number.isFinite(message.wait) ? Math.max(0, message.wait) : 0;
      const delay = wait ? wait + randomBetween(50, 200) : randomBetween(150, 400);
      scheduleAction(client, delay, metrics, runState);
    }
  });

  ws.on('error', () => {
    failBeforeInit();
    failBinaryNegotiation('connection error before confirmation');
  });

  ws.on('close', () => {
    clearTimeout(connectTimer);
    clearTimeout(client.actionTimer);
    clearTimeout(client.responseTimer);
    clearTimeout(client.negotiationTimer);
    metrics.disconnections++;
    if (client.initialized && runState.running && !runState.stopping)
      metrics.unexpectedDisconnections++;
    failBinaryNegotiation('connection closed before confirmation');
    failBeforeInit();
    resolveClosed();
  });

  return client;
}

function scheduleAction(client, delay, metrics, runState) {
  if (!runState.running || !client.initialized || client.ws.readyState !== WebSocket.OPEN ||
      (client.binaryRequested && !client.binaryNegotiated) ||
      client.pendingAction || client.actionTimer) return;
  client.actionTimer = setTimeout(() => {
    client.actionTimer = null;
    sendAction(client, metrics, runState);
  }, delay);
}

function sendAction(client, metrics, runState) {
  if (!runState.running || client.ws.readyState !== WebSocket.OPEN || client.pendingAction) return;

  const size = client.size;
  const half = Math.ceil(size / 2);
  const x0 = client.team & 1 ? half : 0;
  const x1 = client.team & 1 ? size - 1 : half - 1;
  const y0 = client.team & 2 ? half : 0;
  const y1 = client.team & 2 ? size - 1 : half - 1;
  const x = x0 + randomInt(x1 - x0 + 1);
  const y = y0 + randomInt(y1 - y0 + 1);
  const seq = ++client.seq;
  const action = {
    t: 'act',
    seq,
    tool: 'pen',
    pts: [[x, y]],
    c: 1 + randomInt(15),
    f: 0,
  };

  client.pendingAction = { seq, sentAt: performance.now() };
  metrics.actionsSent++;
  client.responseTimer = setTimeout(() => {
    if (!client.pendingAction || client.pendingAction.seq !== seq) return;
    client.pendingAction = null;
    metrics.actionTimeouts++;
    if (runState.running) scheduleAction(client, 250, metrics, runState);
  }, RESPONSE_TIMEOUT_MS);

  client.ws.send(JSON.stringify(action), (error) => {
    if (!error || !client.pendingAction || client.pendingAction.seq !== seq) return;
    clearTimeout(client.responseTimer);
    client.pendingAction = null;
    metrics.sendErrors++;
    if (runState.running) scheduleAction(client, 250, metrics, runState);
  });
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
}

function formatTimings(values) {
  if (!values.total) return 'no samples';
  return `n=${values.total}, p50=${percentile(values.values, 0.5).toFixed(1)} ms, ` +
    `p95=${percentile(values.values, 0.95).toFixed(1)} ms, max=${Math.max(...values.values).toFixed(1)} ms`;
}

async function closeClients(clients, runState) {
  runState.running = false;
  runState.stopping = true;
  for (const client of clients) {
    clearTimeout(client.actionTimer);
    clearTimeout(client.responseTimer);
    if (client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(JSON.stringify({ t: 'leave' }), (error) => {
          if (error && client.ws.readyState === WebSocket.OPEN)
            client.ws.close(1000, 'Load test complete');
        });
        setTimeout(() => {
          if (client.ws.readyState === WebSocket.OPEN)
            client.ws.close(1000, 'Load test complete');
        }, 300);
      } catch (_) {
        client.ws.close(1000, 'Load test complete');
      }
    }
  }

  const allClosed = Promise.all(clients.map(client => client.closed));
  const timedOut = await Promise.race([allClosed.then(() => false), sleep(CLOSE_TIMEOUT_MS).then(() => true)]);
  if (timedOut) {
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.CLOSED) client.ws.terminate();
    }
    await Promise.race([allClosed, sleep(1000)]);
  }
}

function printSummary(options, metrics, clients) {
  console.log('\n=== Pixel Battle WebSocket load test ===');
  console.log(`target: ${options.target}`);
  console.log(`duration: ${options.seconds}s   requested players: ${options.players}   protocol: ${options.protocol}`);
  console.log(`connections: ${metrics.connectionsSucceeded} successful, ${metrics.connectionsFailed} failed`);
  if (options.protocol === 'binary') {
    console.log(`binary negotiation: ${metrics.binaryNegotiationsSucceeded} confirmed, ${metrics.binaryNegotiationsFailed} failed`);
    if (metrics.binaryNegotiationFailureDetails.length) {
      const failures = metrics.binaryNegotiationFailureDetails.slice(0, 5)
        .map(item => `${item.client}: ${item.reason}`).join('; ');
      const remaining = metrics.binaryNegotiationFailureDetails.length - 5;
      console.log(`negotiation failure details: ${failures}${remaining > 0 ? `; and ${remaining} more` : ''}`);
    }
  } else console.log('binary negotiation: not requested (legacy JSON mode)');
  console.log(`pixel updates: ${metrics.pixelUpdatesBinary} binary frames, ${metrics.pixelUpdatesJson} JSON messages`);
  console.log(`binary protocol checks: ${metrics.invalidBinaryFrames} malformed binary frames, ` +
    `${metrics.unnegotiatedBinaryPixelUpdates} unnegotiated binary px updates, ` +
    `${metrics.binaryClientJsonPixelUpdates} JSON px updates to negotiated clients`);
  if (options.protocol === 'binary') {
    const negotiated = clients.filter(client => client.binaryNegotiated);
    const missingUpdates = negotiated.filter(client => client.binaryPixelUpdates === 0);
    metrics.binaryClientsWithoutBinaryUpdates = missingUpdates.length;
    console.log(`binary px delivery: ${negotiated.length - missingUpdates.length}/${negotiated.length} negotiated clients received binary px updates`);
    if (missingUpdates.length)
      console.log(`clients without binary px updates: ${missingUpdates.map(client => `LoadBot${client.index}`).join(', ')}`);
  }
  console.log(`actions: ${metrics.actionsSent} sent, ${metrics.actionsAccepted} accepted, ${metrics.actionsRejected} rejected, ` +
    `${metrics.actionTimeouts} timed out, ${metrics.sendErrors} send errors, ${metrics.actionsPendingAtShutdown} awaiting response at shutdown`);
  console.log(`disconnections: ${metrics.disconnections} total, ${metrics.unexpectedDisconnections} unexpected during test`);
  console.log(`connection response time: ${formatTimings(metrics.connectionTimes)}`);
  console.log(`action response time: ${formatTimings(metrics.actionResponseTimes)}`);
  console.log(`broadcast delivery time: ${formatTimings(metrics.broadcastTimes)}`);
}

async function main() {
  const options = readOptions();
  const metrics = createMetrics();
  const runState = { running: false, stopping: false };
  console.log(`Connecting ${options.players} simulated players to ${options.target} ...`);
  console.log('Drawing actions will be written to the target server; prefer an isolated local DATA_DIR.');

  const clients = Array.from({ length: options.players },
    (_, i) => createClient(i, options.target, metrics, runState, options.protocol));
  await Promise.all(clients.map(client => client.ready));

  if (metrics.connectionsSucceeded > 0) {
    runState.running = true;
    for (const client of clients) scheduleAction(client, randomBetween(0, 500), metrics, runState);
    await sleep(options.seconds * 1000);
  }

  runState.running = false;
  const drainUntil = Date.now() + 1000;
  while (clients.some(client => client.pendingAction) && Date.now() < drainUntil) await sleep(20);
  metrics.actionsPendingAtShutdown = clients.filter(client => client.pendingAction).length;
  await closeClients(clients, runState);
  printSummary(options, metrics, clients);
  const binaryCheckFailed = options.protocol === 'binary' &&
    (metrics.binaryNegotiationsFailed > 0 || metrics.invalidBinaryFrames > 0 ||
      metrics.unnegotiatedBinaryPixelUpdates > 0 || metrics.binaryClientJsonPixelUpdates > 0 ||
      metrics.binaryNegotiationsSucceeded !== metrics.connectionsSucceeded ||
      metrics.binaryPixelUpdates === 0 || metrics.binaryClientsWithoutBinaryUpdates > 0);
  if (metrics.connectionsSucceeded === 0 || binaryCheckFailed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`Load test failed: ${error.message}`);
  process.exitCode = 1;
});
