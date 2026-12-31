import { watch, readdirSync, realpathSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const home = process.env.CODEX_HOME || join(homedir(), '.codex');
const chunkSize = 128 * 1024;
const initialBytes = 2 * 1024 * 1024;

// Resolve only ids in the Host's live snapshot. Never tail arbitrary database paths.
function rollout(id) {
  const name = readdirSync(home)
    .filter((x) => /^state_\d+\.sqlite$/.test(x))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
  if (!name) return;
  const db = new DatabaseSync(join(home, name), { readOnly: true });
  try {
    const path = db.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(id)?.rollout_path;
    if (!path) return;
    const file = realpathSync(path);
    if (
      file.startsWith(realpathSync(join(home, 'sessions')) + sep) &&
      file.endsWith('-' + id + '.jsonl')
    )
      return file;
  } finally {
    db.close();
  }
}

export function applyLine(state, line) {
  if (!line.includes('"event_msg"') && !line.includes('"response_item"')) return;
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return;
  }
  const p = entry.payload;
  if (!p) return;
  if (entry.type === 'event_msg') {
    if (p.type === 'task_started') {
      state.started = p.started_at * 1000;
      state.turnId = p.turn_id;
      state.progress = '';
      state.tool = '';
      state.interrupted = false;
      state.ended = false;
    } else if (['task_complete', 'turn_aborted', 'task_aborted'].includes(p.type)) {
      state.ended = true;
      state.interrupted = p.type !== 'task_complete';
      state.tool = '';
    }
  }
  if (entry.type !== 'response_item' || state.ended) return;
  if (
    p.type === 'message' &&
    p.role === 'assistant' &&
    p.phase === 'commentary' &&
    Array.isArray(p.content)
  ) {
    const text = p.content
      .map((part) => part?.text || '')
      .join(' ')
      .split('\n')
      .filter((s) => !s.trimStart().startsWith('::'))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) state.progress = text.slice(0, 320);
  } else if (p.type === 'function_call' || p.type === 'custom_tool_call') {
    state.tool =
      p.namespace === 'mcp__cua_repl' ? 'interface' : p.name === 'apply_patch' ? 'editing' : 'tool';
  } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
    state.tool = '';
  }
}

export function follow(id, changed, failed) {
  const file = rollout(id);
  if (!file) return;
  const state = { progress: '', tool: '', started: 0 };
  let offset = Math.max(0, statSync(file).size - initialBytes);
  let fragment = Buffer.alloc(0);
  function read() {
    const size = statSync(file).size;
    if (size === offset) return;
    if (size < offset || size - offset > initialBytes) {
      offset = Math.max(0, size - initialBytes);
      fragment = Buffer.alloc(0);
    }
    const fd = openSync(file, 'r');
    try {
      while (offset < size) {
        const chunk = Buffer.alloc(Math.min(chunkSize, size - offset));
        const count = readSync(fd, chunk, 0, chunk.length, offset);
        if (!count) break;
        offset += count;
        const data = Buffer.concat([fragment, chunk.subarray(0, count)]);
        let pos = 0;
        let end;
        while ((end = data.indexOf(10, pos)) >= 0) {
          if (end - pos <= chunkSize) applyLine(state, data.toString('utf8', pos, end));
          pos = end + 1;
        }
        fragment = data.length - pos > chunkSize ? Buffer.alloc(0) : Buffer.from(data.subarray(pos));
      }
    } finally {
      closeSync(fd);
    }
  }
  let pending;
  const watcher = watch(file, (kind) => {
    if (kind === 'rename') return failed();
    pending ??= setTimeout(() => {
      pending = undefined;
      const { progress, tool, started } = state;
      try {
        read();
        if (progress !== state.progress || tool !== state.tool || started !== state.started) changed();
      } catch {
        failed();
      }
    }, 60);
  });
  watcher.on('error', failed);
  try {
    read();
  } catch (err) {
    watcher.close();
    throw err;
  }
  return {
    state,
    close() {
      clearTimeout(pending);
      watcher.close();
    },
  };
}
