import { createServer } from 'node:http';
import { createPanel, readResult } from './backend/desktop.mjs';
import { presentation } from './backend/presentation.mjs';
import { agentIcons } from './backend/icons.mjs';
import { messages, failure } from './backend/messages.mjs';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { html, editorHtml } from './island.mjs';
import { follow } from './progress.mjs';
import { defaults, globalShortcut, parseShortcut } from './shortcuts.mjs';

const ACTIVE_MS = 1200;
const IDLE_MS = 3000;
const RESULT_MS = 12000;
const EDITOR_LOAD_TIMEOUT_MS = 10000;
const WIDTH = 432;
const HEIGHT = 438;
const active = (row) => row.state === 'running' || row.state === 'waiting';

export async function activate(ctx) {
  if (!ctx.windows?.available || !ctx.activity)
    throw Error('Otto Island requires the CodexHost desktop shell and activity API.');
  const prefix = '/' + randomBytes(24).toString('hex') + '/';
  const assets = new Map([
    ['', ['text/html', html]],
    ['compose', ['text/html', editorHtml]],
    ['editor.css', ['text/css', readFileSync(join(ctx.extensionDir, 'editor.css'))]],
    ['editor.mjs', ['text/javascript', readFileSync(join(ctx.extensionDir, 'editor.mjs'))]],
    ['shortcuts.mjs', ['text/javascript', readFileSync(join(ctx.extensionDir, 'shortcuts.mjs'))]],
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
  const view = presentation(publish);
  const plans = new Map();
  const icons = agentIcons(ctx, changed);
  let editor;
  let listRevision = 0;
  const native = createPanel(
    ctx,
    openSession,
    (value) => setHover('native', value),
    icons,
    compose,
    () => {
      // A dead renderer cannot dismiss its editor. Never replay the form on recovery.
      if (editor && !visible) closeEditor();
      else wake();
    },
  );
  let hoverSource;
  function setHover(source, value) {
    if (editor && source !== 'editor') return;
    if (closed || (value ? hoverSource === source : hoverSource !== source)) return;
    const now = Date.now();
    hoverSource = value ? source : undefined;
    for (const row of finished.values()) {
      if (value) row.pausedAt ??= now;
      else if (row.pausedAt != null) {
        row.expires += now - row.pausedAt;
        row.pausedAt = undefined;
      }
    }
    view.hover(value);
  }
  const dockWindows = () => process.platform === 'win32' && settings.topEdge !== false;
  const useNative = () => process.platform === 'darwin' && settings.topEdge !== false;
  let shortcut;
  function applySettings(values) {
    settings = values;
    shortcut = useNative() ? parseShortcut(globalShortcut(values.shortcut)) : undefined;
  }

  function shortcuts(values) {
    return {
      localShortcut: values.localShortcut ?? defaults.localShortcut,
      ...(useNative() && native.ready
        ? { shortcut: globalShortcut(values.shortcut ?? defaults.shortcut) }
        : {}),
    };
  }

  async function saveShortcuts({ previous, values }) {
    const current = await ctx.readSettings();
    if (
      !previous ||
      !values ||
      Object.hasOwn(previous, 'shortcut') !== Object.hasOwn(shortcuts(current), 'shortcut')
    )
      return { error: 'changed' };
    const patch = {};
    for (const [field, old] of Object.entries(shortcuts(current))) {
      if (previous?.[field] !== old) return { error: 'changed' };
      const binding = parseShortcut(values?.[field]);
      if (binding === undefined) return { error: 'badShortcut' };
      if (field === 'shortcut' && binding && !(await native.checkShortcut(binding)))
        return { error: 'taken' };
      patch[field] = binding?.name ?? 'off';
    }
    if (patch.shortcut && patch.shortcut !== 'off' && patch.shortcut === patch.localShortcut)
      return { error: 'duplicate' };
    const latest = await ctx.readSettings();
    if (
      latest.topEdge !== current.topEdge ||
      Object.keys(patch).some((field) => current[field] !== latest[field])
    )
      return { error: 'changed' };
    const saved = await ctx.writeSettings({ ...latest, ...patch });
    if (patch.shortcut && shortcut?.name === patch.shortcut && !native.shortcutReady)
      native.update(payload);
    wake();
    return { values: shortcuts(saved) };
  }
  const abort = new AbortController();
  let reading = 0;

  function compose({ id, fromList = false } = {}) {
    if (closed || editor) return false;
    const row = id === undefined ? undefined : rows.find((item) => item.threadId === id);
    if (id !== undefined && !row) return false;
    if (row?.pending === 'approval' && row.state === 'waiting') return false;
    const key = randomBytes(16).toString('hex');
    const language = settings.language || 'auto';
    const mode = row?.state === 'waiting' ? 'answer' : row ? 'reply' : 'new';
    const params = new URLSearchParams({ key, language, mode });
    if (fromList) params.set('fromList', '1');
    editor = {
      key,
      id,
      ready: 0,
      height: { reply: 248, new: 306, answer: 370 }[mode],
      url: origin + prefix + 'compose#' + params,
      request: messages(row, abort.signal, ctx.dataDir),
    };
    // A failed navigation must not leave hover and subsequent replies locked.
    editor.loadTimer = setTimeout(closeEditor, EDITOR_LOAD_TIMEOUT_MS);
    setHover('editor', true);
    publish();
    operation = operation.then(reconcile).catch(() => {
      readError = true;
    });
    return true;
  }
  function closeEditor(back = false) {
    clearTimeout(editor?.loadTimer);
    editor = undefined;
    if (back && rows.length) {
      // Keep the list pinned until the pointer leaves the restored panel.
      setHover(visible ? 'web' : 'native', true);
      listRevision++;
      publish();
    } else setHover('editor', false);
    wake();
  }
  async function editorAction(req, res, action) {
    res.setHeader('Content-Type', 'application/json');
    const session = editor;
    if (!session || req.headers['content-type'] !== 'application/json') return res.writeHead(403).end();
    const write = action === 'send' || action === 'answer' || action === 'create';
    let acquired = false;
    try {
      let text = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        text += chunk;
        if (text.length > 1024 * 1024) return res.writeHead(413).end();
      }
      const params = JSON.parse(text);
      if (!params || session !== editor || params.key !== session.key) return res.writeHead(403).end();
      if (action === 'ready') {
        clearTimeout(session.loadTimer);
        // A reloaded window needs its own first paint before replacing the list.
        session.ready++;
        res.end('{}');
        publish();
        return;
      }
      if (session.writing) return res.end(JSON.stringify({ error: 'busy' }));
      if (action === 'close' || action === 'back') {
        res.end('{}');
        closeEditor(action === 'back');
        return;
      }
      if (action === 'open' && session.id) {
        await ctx.windows.showHost('/?session=' + encodeURIComponent(session.id));
        res.end('{}');
        if (editor === session) closeEditor();
        return;
      }
      if (write || action === 'saveShortcuts') {
        session.writing = true;
        acquired = true;
      }
      if (!session.id && action === 'shortcuts') {
        const values = shortcuts(await ctx.readSettings());
        return res.end(JSON.stringify({ values, ready: native.shortcutReady }));
      }
      if (!session.id && action === 'saveShortcuts') {
        const result = await saveShortcuts(params);
        return res.end(JSON.stringify(result));
      }
      const result = await session.request(action, params);
      if (result.agents) {
        // Keep descriptor lookups below CH's concurrent metadata limit.
        for (const item of result.agents) {
          if (editor !== session) break;
          const agent = await icons.describe(item.id);
          item.label = agent.name;
          item.icon = agent.icon;
        }
      }
      if (result.harnessId) {
        const agent = await icons.describe(result.harnessId);
        result.harness = agent.name;
        result.icon = agent.icon;
      }
      if (result.receipt === 'created' && editor === session) {
        // Navigation can fail after CH has already accepted the first turn.
        try {
          await ctx.windows.showHost('/?session=' + encodeURIComponent(result.threadId));
        } catch {
          result.receipt = 'createdInBackground';
        }
      }
      res.end(JSON.stringify(result));
      if (write) wake();
    } catch (error) {
      res.end(JSON.stringify({ error: failure(error, write) }));
    } finally {
      if (acquired) session.writing = false;
    }
  }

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
      if (!row.needsReply || row.expires <= (row.pausedAt ?? Date.now())) continue;
      row.needsReply = false;
      reading++;
      readResult(row.threadId, row.turnId, abort.signal)
        .then((result) => {
          if (!result || closed || settings.preview === false || finished.get(row.threadId) !== row)
            return;
          row.title = result.title || row.title;
          row.preview = result.text || row.preview;
          row.expires = Date.now() + RESULT_MS;
          if (hoverSource) row.pausedAt = Date.now();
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
  function publish(initial = false) {
    clearTimeout(publishTimer);
    publishTimer = undefined;
    if (closed) return;
    const sessions = rows.map((row) => {
      const detail = trackers.get(row.threadId)?.state;
      const title = row.title?.trim() || row.project?.trim();
      return {
        id: row.threadId,
        turn: detail?.turnId,
        title,
        project: row.project && row.project !== title ? row.project : undefined,
        harness: row.harness?.name,
        icon: icons.lookup(row.harness?.id),
        initial: Array.from(row.harness?.name?.trim() || row.harness?.id || '')[0]?.toUpperCase(),
        state: row.state,
        progress: settings.preview === false ? '' : detail?.progress || row.preview || '',
        tool: row.state === 'waiting' ? row.pending : detail?.tool || row.lastAction || '',
        target:
          settings.preview !== false && row.state !== 'waiting'
            ? detail?.target || row.target
            : undefined,
        plan:
          settings.preview !== false ? detail?.plan || plans.get(row.threadId) || row.plan : undefined,
        started: detail?.started || 0,
        duration: row.duration,
        alert: row.alert,
      };
    });
    const { pinned, ...display } = view.display(sessions, settings, initial);
    // The first frame of a hover is drawn before the panel can report it to us.
    const firstId = hoverSource ? pinned : display.focusId;
    if (firstId) {
      const index = sessions.findIndex((row) => row.id === firstId);
      if (index > 0) sessions.unshift(...sessions.splice(index, 1));
    }
    const next = JSON.stringify({
      sessions,
      editor: editor?.url,
      editorHeight: editor?.height,
      editorReady: editor?.ready,
      listRevision,
      shortcut,
      ...display,
      sound: settings.sound !== false,
      language: settings.language || 'auto',
      docked: dockWindows(),
      place,
    });
    if (next === payload) return;
    payload = next;
    updates++;
    if (useNative()) native.update(payload);
    for (const client of clients) client.write('data: ' + payload + '\n\n');
  }
  function changed() {
    if (!closed) publishTimer ??= setTimeout(publish, 90);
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
      const tracker = follow(
        id,
        (newTurn) => {
          if (newTurn) plans.delete(id);
          changed();
        },
        failed,
      );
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
      plans.clear();
      revision = snapshot.revision;
      epoch = snapshot.epoch;
    }
    const alerts = new Map();
    if (revision !== snapshot.revision) {
      for (const event of snapshot.notifications
        .filter((item) => item.revision > revision)
        .sort((a, b) => a.revision - b.revision)) {
        alerts.delete(event.threadId);
        alerts.set(event.threadId, event);
      }
      revision = snapshot.revision;
    }
    function finish(id, row, state, alert) {
      const detail = trackers.get(id)?.state;
      const reply = state === 'completed' && detail?.reply;
      const started = detail?.started;
      const duration = started ? Math.max(0, now - started) : undefined;
      const lifetime = state === 'interrupted' ? 5000 : RESULT_MS;
      finished.delete(id);
      finished.set(id, {
        ...row,
        threadId: id,
        state,
        duration,
        alert,
        expires: now + lifetime,
        pausedAt: hoverSource ? now : undefined,
        turnId: detail?.turnId,
        preview: reply || detail?.progress || '',
        lastAction: detail?.tool || '',
        target: detail?.target,
        plan: detail?.plan || plans.get(id),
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
        if (
          !['completed', 'failed'].includes(row.state) ||
          finished.has(id) ||
          previous.get(id)?.state === row.state
        )
          continue;
        // Codex thread timestamps use Unix seconds. Other harnesses may provide milliseconds.
        const seconds = row.updatedAt < 1e12;
        const since = seconds ? Math.floor(lastScan / 1000) : lastScan;
        if (row.updatedAt >= since) finish(id, row, row.state);
      }
    }
    lastScan = now;
    const pendingInputs = new Map();
    for (const event of snapshot.notifications) {
      if (event.kind !== 'approval' && event.kind !== 'question') continue;
      if (event.revision > (pendingInputs.get(event.threadId)?.revision ?? -1))
        pendingInputs.set(event.threadId, event);
    }
    const running = [];
    for (const [id, row] of current) {
      if (!active(row)) continue;
      const prior = previous.get(id);
      finished.delete(id);
      if (settings.preview !== false) attach(row, now);
      if (row.state === 'waiting') {
        const interaction = pendingInputs.get(id);
        const alert =
          alerts.get(id)?.revision ?? (prior?.state === 'waiting' ? prior.alert : undefined);
        const pending = interaction?.kind || prior?.pending || 'input';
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
      if (row.expires <= (row.pausedAt ?? now) || (id === openedId && row.state === 'completed'))
        finished.delete(id);
    }
    for (const id of plans.keys())
      if (!current.has(id) || !active(current.get(id)) || settings.preview === false) plans.delete(id);
    previous = current;
    if (settings.preview === false) {
      for (const row of finished.values()) {
        row.preview = '';
        row.lastAction = '';
        row.target = row.plan = undefined;
      }
    }
    rows = [...running, ...finished.values()];
    loadResults();
    publish(initial);
  }

  // Only the local, per-activation capability URL serves this window.
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
    );
    if (
      closed ||
      req.headers.host !== new URL(origin).host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      !req.url.startsWith(prefix)
    )
      return res.writeHead(403).end();
    const path = req.url.slice(prefix.length);
    if (path === 'favicon.ico') return res.writeHead(204).end();
    if (req.method === 'GET' && path.startsWith('icons/')) {
      const icon = icons.get(path.slice(6));
      if (!icon) return res.writeHead(404).end();
      return res
        .writeHead(200, {
          'Content-Type': icon.type,
          'Cache-Control': 'private, max-age=3600',
          'Content-Security-Policy': "sandbox; default-src 'none'",
        })
        .end(icon.bytes);
    }
    if (req.method === 'GET' && assets.has(path)) {
      const [type, body] = assets.get(path);
      return res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(body);
    }
    if (req.method === 'GET' && path === 'events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      clients.add(res);
      res.on('close', () => {
        clients.delete(res);
        if (!clients.size) setHover('web', false);
      });
      res.write('data: ' + payload + '\n\n');
      return;
    }
    if (req.method !== 'POST' || req.headers.origin !== origin) return res.writeHead(403).end();
    if (path.startsWith('editor/')) return editorAction(req, res, path.slice(7));
    if (path === 'compose' || path.startsWith('reply/')) {
      const row =
        path === 'compose'
          ? undefined
          : rows.find((r) => encodeURIComponent(r.threadId) === path.slice(6));
      if (path !== 'compose' && !row) return res.writeHead(404).end();
      return res.writeHead(compose({ id: row?.threadId, fromList: true }) ? 204 : 409).end();
    }
    if (path === 'hover/on' || path === 'hover/off') {
      if (visible && clients.size) setHover('web', path === 'hover/on');
      return res.writeHead(204).end();
    }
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
    const needed = rows.length > 0 || !!editor;
    if (!needed && hoverSource) setHover(hoverSource, false);
    // Keep a fallback editor in its original window until the user finishes typing.
    const wantsPanel = useNative() && !(editor && visible) && (needed || shortcut);
    if (!wantsPanel) native.stop();
    if (wantsPanel && (await native.show(payload))) {
      if (visible) await ctx.windows.close();
      visible = false;
      return;
    }
    if (needed && (!visible || (!clients.size && Date.now() >= reconnectAt))) {
      reconnectAt = Date.now() + 15000;
      await ctx.windows.open(windowOptions);
      visible = true;
    } else if (!needed && visible) {
      await ctx.windows.close();
      visible = false;
    }
  }
  async function refresh(forceSettings = false) {
    if (closed) return;
    clearTimeout(timer);
    try {
      const now = Date.now();
      if (forceSettings || now >= nextSettings) {
        const wasDocked = dockWindows();
        applySettings(await ctx.readSettings());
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
  let wakePending = false;
  function wake() {
    if (closed || wakePending) return false;
    wakePending = true;
    operation = operation.then(() => {
      wakePending = false;
      return refresh(true);
    });
    return true;
  }
  ctx.handle('refresh', wake);
  ctx.handle('compose', () => compose());
  ctx.handle('binding', (params) => parseShortcut(params?.value ?? defaults.localShortcut) ?? null);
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
  ctx.handle('plan', (params) => {
    const { threadId, done, total, step } = params || {};
    if (
      closed ||
      settings.preview === false ||
      !rows.some((row) => row.threadId === threadId && active(row))
    )
      return false;
    if (
      !Number.isSafeInteger(total) ||
      !Number.isSafeInteger(done) ||
      total < 1 ||
      done < 0 ||
      done > total
    )
      return false;
    plans.set(threadId, { done, total, step: typeof step === 'string' ? step.slice(0, 100) : '' });
    publish();
    return true;
  });
  ctx.handle('status', () => ({
    readError,
    updates,
    connected: clients.size,
    tracked: trackers.size,
    visible,
    nativePanel: native.ready,
    composing: !!editor,
    shortcutReady: !!shortcut && native.shortcutReady,
    sessions: rows.map((row) => ({
      state: row.state,
      hasAgentIcon: !!icons.get(row.harness?.id),
      hasProgress: !!(trackers.get(row.threadId)?.state.progress || row.preview),
      hasStart: !!trackers.get(row.threadId)?.state.started,
    })),
  }));
  operation = refresh();
  await operation;
  return async () => {
    closed = true;
    clearTimeout(editor?.loadTimer);
    clearTimeout(timer);
    clearTimeout(publishTimer);
    view.stop();
    abort.abort();
    native.stop();
    await operation;
    for (const id of trackers.keys()) remove(id);
    for (const client of clients) client.end();
    server.close();
    if (visible) await ctx.windows.close();
  };
}
