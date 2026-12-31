import { createServer } from 'node:http';
import { createPanel, readResult } from './backend/desktop.mjs';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { html } from './island.mjs';
import { follow } from './progress.mjs';

const ACTIVE_MS = 1200;
const IDLE_MS = 3000;
const RESULT_MS = 12000;
const WIDTH = 432;
const HEIGHT = 438;
const active = (row) => row.state === 'running' || row.state === 'waiting';

export async function activate(ctx) {
  if (!ctx.windows?.available || !ctx.activity)
    throw Error('Otto Island requires the CodexHost desktop shell and activity API.');
  const prefix = '/' + randomBytes(24).toString('hex') + '/';
  const assets = new Map([
    ['', ['text/html', html]],
    ['icon.png', ['image/png', readFileSync(join(ctx.extensionDir, 'assets', 'icon.png'))]],
    ['panel.css', ['text/css', readFileSync(join(ctx.extensionDir, 'panel.css'))]],
    ['strings.mjs', ['text/javascript', readFileSync(join(ctx.extensionDir, 'strings.mjs'))]],
    ['panel.mjs', ['text/javascript', readFileSync(join(ctx.extensionDir, 'panel.mjs'))]],
  ]);
  const clients = new Set();
  const trackers = new Map();
  const retry = new Map();
  const finished = new Map();
  const positionFile = join(ctx.dataDir, 'window-position.json');
  let place = !existsSync(positionFile);
  let rows = [];
  let previous = new Map();
  let settings = {};
  let epoch, revision, origin, timer, publishTimer;
  let closed = false,
    visible = false,
    readError = false;
  let payload = '',
    updates = 0,
    nextSettings = 0,
    reconnectAt = 0;
  let operation = Promise.resolve();
  const native = createPanel(ctx, openSession);
  const dockWindows = () => process.platform === 'win32' && settings.topEdge !== false;
  const useNative = () => process.platform === 'darwin' && settings.topEdge !== false;
  const abort = new AbortController();
  let reading = 0;

  function dismiss(row) {
    if (closed || row?.state !== 'completed' || finished.get(row.threadId) !== row) return;
    finished.delete(row.threadId);
    rows = rows.filter((item) => item !== row);
    publish();
    if (!rows.length) {
      operation = operation.then(reconcile).catch(() => {
        readError = true;
      });
    }
  }

  async function openSession(id) {
    const row = rows.find((item) => item.threadId === id);
    if (!row) return;
    await ctx.windows.showHost('/?session=' + encodeURIComponent(id));
    dismiss(row);
  }

  function loadResults() {
    if (closed || settings.preview === false) return;
    for (const row of finished.values()) {
      if (reading >= 2) break;
      if (!row.needsReply || row.expires <= Date.now()) continue;
      row.needsReply = false;
      reading++;
      readResult(row.threadId, row.turnId, abort.signal)
        .then((result) => {
          if (!result || closed || settings.preview === false || finished.get(row.threadId) !== row)
            return;
          row.title = result.title || row.title;
          row.preview = result.text || row.preview;
          row.expires = Date.now() + RESULT_MS;
          publish();
        })
        .catch((err) => {
          if (!closed) console.warn('Otto Island result unavailable', err.code || err.name);
        })
        .finally(() => {
          reading--;
          loadResults();
        });
    }
  }

  // Coalesce bursts from concurrent file watchers and only send visible changes.
  function publish() {
    clearTimeout(publishTimer);
    publishTimer = undefined;
    if (closed) return;
    const sessions = rows.map((row) => {
      const detail = trackers.get(row.threadId)?.state;
      return {
        id: row.threadId,
        title: row.title || row.project,
        state: row.state,
        progress: settings.preview === false ? '' : detail?.progress || row.preview || '',
        tool: row.state === 'waiting' ? row.pending : detail?.tool || row.lastAction || '',
        started: detail?.started || 0,
        duration: row.duration,
        alert: row.alert,
      };
    });
    const next = JSON.stringify({
      sessions,
      sound: settings.sound !== false,
      language: settings.language || 'auto',
      docked: dockWindows(),
      place,
    });
    if (next === payload) return;
    payload = next;
    updates++;
    if (rows.length && useNative()) native.update(payload);
    for (const client of clients) client.write('data: ' + payload + '\n\n');
  }
  function changed() {
    publishTimer ??= setTimeout(publish, 90);
  }
  function remove(id) {
    trackers.get(id)?.close();
    trackers.delete(id);
  }
  function attach(row, now) {
    const id = row.threadId;
    if (trackers.has(id) || retry.get(id) > now || (row.harness && row.harness.id !== 'codex')) return;
    function failed() {
      remove(id);
      retry.set(id, Date.now() + 15000);
      changed();
    }
    try {
      const tracker = follow(id, changed, failed);
      if (tracker) trackers.set(id, tracker);
      else retry.set(id, now + 10000);
    } catch {
      failed();
    }
  }

  let lastScan = 0;
  function update(snapshot, now, openedId) {
    const initial = epoch !== snapshot.epoch;
    const current = new Map(snapshot.sessions.map((s) => [s.threadId, s]));
    // Seed a cursor on startup. An epoch change invalidates the old notification history.
    if (initial) {
      previous.clear();
      finished.clear();
      revision = snapshot.revision;
      epoch = snapshot.epoch;
    }
    const alerts = new Map();
    if (revision !== snapshot.revision) {
      for (const event of snapshot.notifications) {
        if (event.revision > revision) alerts.set(event.threadId, event);
      }
      revision = snapshot.revision;
    }
    function finish(id, row, state, alert) {
      const detail = trackers.get(id)?.state;
      const reply = state === 'completed' && detail?.reply;
      const started = detail?.started;
      const duration = started ? Math.max(0, now - started) : undefined;
      const lifetime = state === 'interrupted' ? 5000 : RESULT_MS;
      finished.set(id, {
        ...row,
        threadId: id,
        state,
        duration,
        alert,
        expires: now + lifetime,
        turnId: detail?.turnId,
        preview: reply || detail?.progress || '',
        lastAction: detail?.tool || '',
        needsReply: state === 'completed' && !reply,
      });
    }
    for (const [id, event] of alerts) {
      const row = current.get(id);
      if (row && active(row)) continue;
      if (event.kind === 'completed' || event.kind === 'failed') {
        finish(id, row || previous.get(id), event.kind, event.revision);
      }
    }
    for (const [id, last] of previous) {
      const row = current.get(id);
      if (!active(last) || (row && active(row)) || finished.has(id)) continue;
      if (trackers.get(id)?.state.interrupted) finish(id, last, 'interrupted');
      else if (row?.state === 'completed' || row?.state === 'failed') finish(id, row, row.state);
    }
    // A fast turn can enter and leave the running state between activity snapshots.
    if (!initial) {
      for (const [id, row] of current) {
        if (row.state !== 'completed' || finished.has(id) || previous.get(id)?.state === 'completed')
          continue;
        // Codex thread timestamps use Unix seconds. Other harnesses may provide milliseconds.
        const seconds = row.updatedAt < 1e12;
        const since = seconds ? Math.floor(lastScan / 1000) : lastScan;
        if (row.updatedAt >= since) finish(id, row, row.state);
      }
    }
    lastScan = now;
    const running = [];
    for (const [id, row] of current) {
      if (!active(row)) continue;
      finished.delete(id);
      if (settings.preview !== false) attach(row, now);
      const event = alerts.get(id);
      if (row.state === 'waiting') {
        const prior = previous.get(id);
        const alert = event?.revision ?? (prior?.state === 'waiting' ? prior.alert : undefined);
        const pending = ['approval', 'question'].includes(event?.kind)
          ? event.kind
          : prior?.pending || 'input';
        const waiting = { ...row, alert, pending };
        running.push(waiting);
        current.set(id, waiting);
        continue;
      }
      running.push(row);
    }
    for (const id of trackers.keys()) {
      if (settings.preview === false || !current.has(id) || !active(current.get(id))) remove(id);
    }
    for (const id of retry.keys()) if (!current.has(id) || !active(current.get(id))) retry.delete(id);
    for (const [id, row] of finished) {
      if (row.expires <= now || (id === openedId && row.state === 'completed')) finished.delete(id);
    }
    previous = current;
    if (settings.preview === false) {
      for (const row of finished.values()) {
        row.preview = '';
        row.lastAction = '';
      }
    }
    rows = [...running, ...finished.values()];
    loadResults();
    publish();
  }

  // Only the local, per-activation capability URL serves this window.
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; connect-src 'self'; img-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'",
    );
    if (
      closed ||
      req.headers.host !== new URL(origin).host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      !req.url.startsWith(prefix)
    )
      return res.writeHead(403).end();
    const path = req.url.slice(prefix.length);
    if (req.method === 'GET' && assets.has(path)) {
      const [type, body] = assets.get(path);
      return res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(body);
    }
    if (req.method === 'GET' && path === 'events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      clients.add(res);
      res.on('close', () => clients.delete(res));
      res.write('data: ' + payload + '\n\n');
      return;
    }
    if (req.method !== 'POST' || req.headers.origin !== origin) return res.writeHead(403).end();
    if (path.startsWith('open/')) {
      const row = rows.find((s) => encodeURIComponent(s.threadId) === path.slice(5));
      if (!row) return res.writeHead(404).end();
      try {
        await openSession(row.threadId);
        return res.writeHead(204).end();
      } catch {
        return res.writeHead(503).end();
      }
    }
    const match = /^place\/(\d{3,5})\/(\d{1,3})$/.exec(path);
    if (place && match && Number(match[1]) >= WIDTH) {
      place = false;
      // CH saves the current position on close. Seed the new one afterwards, once.
      res.writeHead(204).end();
      operation = operation
        .then(async () => {
          if (closed) return;
          await ctx.windows.close();
          visible = false;
          const pos = {
            version: 2,
            x: Math.round((Number(match[1]) - WIDTH) / 2),
            y: dockWindows() ? 0 : Number(match[2]),
          };
          await writeFile(positionFile, JSON.stringify(pos), { mode: 0o600 });
          publish();
          await reconcile();
        })
        .catch(() => {
          readError = true;
        });
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const windowOptions = { url: origin + prefix, width: WIDTH, height: HEIGHT };
  async function reconcile() {
    if (closed) return;
    const wantsPanel = rows.length && useNative();
    if (!wantsPanel) native.stop();
    if (wantsPanel && (await native.show(payload))) {
      if (visible) await ctx.windows.close();
      visible = false;
      return;
    }
    if (rows.length && (!visible || (!clients.size && Date.now() >= reconnectAt))) {
      reconnectAt = Date.now() + 15000;
      await ctx.windows.open(windowOptions);
      visible = true;
    } else if (!rows.length && visible) {
      await ctx.windows.close();
      visible = false;
    }
  }
  async function refresh() {
    if (closed) return;
    try {
      const now = Date.now();
      if (now >= nextSettings) {
        const wasDocked = dockWindows();
        settings = await ctx.readSettings();
        if (dockWindows() && (!nextSettings || !wasDocked)) place = true;
        nextSettings = now + 5000;
      }
      const snapshot = await ctx.activity.read();
      if (closed) return;
      update(snapshot, now);
      await reconcile();
      readError = false;
    } catch (err) {
      if (!readError) console.warn('Otto Island refresh failed', err.code || err.name);
      readError = true;
    } finally {
      if (!closed)
        timer = setTimeout(
          () => {
            operation = operation.then(refresh);
          },
          rows.length ? ACTIVE_MS : IDLE_MS,
        );
    }
  }
  ctx.handle('opened', (params) => {
    const id = params?.threadId;
    if (typeof id !== 'string' || !id || id.length > 1024 || closed) return false;
    const row = finished.get(id);
    if (row) {
      dismiss(row);
      return row.state === 'completed';
    }
    // The host may already have the completion, ahead of our next scheduled read.
    operation = operation
      .then(async () => {
        if (closed) return;
        const snapshot = await ctx.activity.read();
        if (closed) return;
        update(snapshot, Date.now(), id);
        await reconcile();
      })
      .catch(() => {
        readError = true;
      });
    return true;
  });
  ctx.handle('status', () => ({
    readError,
    updates,
    connected: clients.size,
    tracked: trackers.size,
    visible,
    nativePanel: native.ready,
    sessions: rows.map((row) => ({
      state: row.state,
      hasProgress: !!(trackers.get(row.threadId)?.state.progress || row.preview),
      hasStart: !!trackers.get(row.threadId)?.state.started,
    })),
  }));
  operation = refresh();
  await operation;
  return async () => {
    closed = true;
    clearTimeout(timer);
    clearTimeout(publishTimer);
    abort.abort();
    native.stop();
    await operation;
    for (const id of trackers.keys()) remove(id);
    for (const client of clients) client.end();
    server.close();
    if (visible) await ctx.windows.close();
  };
}
