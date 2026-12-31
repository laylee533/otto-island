import { watch, readdirSync, realpathSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const home = process.env.CODEX_HOME || join(homedir(), '.codex');
const chunkSize = 128 * 1024;
const initialBytes = 2 * 1024 * 1024;

function indexPath(prefix) {
  const name = readdirSync(home)
    .filter((x) => x.startsWith(prefix) && /^\d+\.sqlite$/.test(x.slice(prefix.length)))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
  return name && join(home, name);
}

// Resumed threads can have a new rollout id after the stable thread id.
function rollout(id) {
  const name = indexPath('state_');
  if (!name) return;
  const db = new DatabaseSync(name, { readOnly: true });
  try {
    const path = db.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(id)?.rollout_path;
    if (!path) return;
    const file = realpathSync(path);
    if (!file.startsWith(realpathSync(join(home, 'sessions')) + sep) || !file.endsWith('.jsonl'))
      return;
    const stem = basename(file, '.jsonl');
    if (stem.endsWith('-' + id)) return { file, rolloutId: id };
    const split = stem.lastIndexOf('_');
    const suffix = stem.slice(split + 1);
    if (
      split > 0 &&
      stem.slice(0, split).endsWith('-' + id) &&
      /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(suffix)
    ) {
      return { file, rolloutId: suffix };
    }
  } finally {
    db.close();
  }
}

// A large tool response can push the turn start and progress outside the tail.
// Use the indexed turn, without loading old turns or scanning the entire log.
function seedTurn(rolloutId, offset, state) {
  const name = indexPath('thread_history_');
  if (!name) return;
  let db;
  try {
    db = new DatabaseSync(name, { readOnly: true });
    const turn = db
      .prepare(
        'SELECT turn_id, started_at, rollout_byte_offset FROM thread_turns WHERE thread_id=? ORDER BY rollout_ordinal DESC LIMIT 1',
      )
      .get(rolloutId);
    if (!turn || turn.rollout_byte_offset == null || turn.rollout_byte_offset >= offset) return;
    state.turnId = turn.turn_id;
    state.started = turn.started_at * 1000;
    const record = db
      .prepare(
        "SELECT json_extract(item_json,'$.text') AS text FROM thread_items WHERE thread_id=? AND turn_id=? AND item_type='agentMessage' AND json_extract(item_json,'$.phase')='commentary' AND substr(trim(json_extract(item_json,'$.text')),1,2)<>'::' ORDER BY rollout_ordinal DESC LIMIT 1",
      )
      .get(rolloutId, turn.turn_id);
    if (record?.text) state.progress = preview(record.text);
    const last = db
      .prepare(
        `SELECT item_type AS type, json_extract(item_json,'$.commandActions[#-1].type') AS action,
              json_extract(item_json,'$.server') AS server
       FROM thread_items WHERE thread_id=? AND turn_id=? AND item_type IN
       ('commandExecution','fileChange','imageView','imageGeneration','webSearch','mcpToolCall')
       ORDER BY rollout_ordinal DESC LIMIT 1`,
      )
      .get(rolloutId, turn.turn_id);
    if (last) state.tool = itemAction(last);
  } catch {
    // Older Codex builds may only have the JSONL source.
  } finally {
    db?.close();
  }
}

export function preview(message) {
  return message
    .split('\n')
    .filter((s) => !s.trimStart().startsWith('::'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

// Use the host's parsed actions. Arguments, paths and command output stay out of the panel.
function itemAction(item) {
  switch (item?.type) {
    case 'commandExecution':
    case 'CommandExecution': {
      const action = item.action || item.parsed_cmd?.at?.(-1)?.type;
      if (action === 'read') return 'read';
      if (action === 'list_files' || action === 'listFiles') return 'list';
      if (action === 'search') return 'search';
      return 'command';
    }
    case 'fileChange':
    case 'FileChange':
      return 'editing';
    case 'imageView':
    case 'ImageView':
      return 'image';
    case 'webSearch':
    case 'WebSearch':
      return 'web';
    case 'mcpToolCall':
    case 'McpToolCall':
      return item.server === 'cua_repl' ? 'interface' : 'tool';
    case 'imageGeneration':
      return 'generate';
    case 'Extension':
      return item.kind === 'image_gen.generation' ? 'generate' : '';
    default:
      return '';
  }
}

function callAction(call) {
  if (call.namespace === 'mcp__cua_repl') return 'interface';
  switch (call.name) {
    case 'apply_patch':
      return 'editing';
    case 'exec_command':
      return 'command';
    case 'view_image':
      return 'image';
    case 'web_search':
      return 'web';
    case 'read_file':
      return 'read';
    case 'list_dir':
      return 'list';
    case 'grep_files':
      return 'search';
    case 'exec':
    case 'wait':
      return '';
    default:
      return 'tool';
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
      state.reply = '';
      state.tool = '';
      state.interrupted = false;
      state.ended = false;
    } else if (!state.ended && (p.type === 'item_started' || p.type === 'item_completed')) {
      if (state.turnId && p.turn_id && p.turn_id !== state.turnId) return;
      state.tool = itemAction(p.item) || state.tool;
    } else if (['task_complete', 'turn_aborted', 'task_aborted'].includes(p.type)) {
      if (state.turnId && p.turn_id && p.turn_id !== state.turnId) return;
      if (p.type === 'task_complete' && typeof p.last_agent_message === 'string') {
        state.reply = preview(p.last_agent_message);
      }
      state.ended = true;
      state.interrupted = p.type !== 'task_complete';
    }
  }
  if (entry.type !== 'response_item' || state.ended) return;
  if (
    p.type === 'message' &&
    p.role === 'assistant' &&
    p.phase === 'commentary' &&
    Array.isArray(p.content)
  ) {
    const text = preview(p.content.map((part) => part?.text || '').join(' '));
    if (text) state.progress = text;
  } else if (p.type === 'function_call' || p.type === 'custom_tool_call') {
    state.tool = callAction(p) || state.tool;
  }
}

export function follow(id, changed, failed) {
  const source = rollout(id);
  if (!source) return;
  const { file, rolloutId } = source;
  const state = { progress: '', tool: '', started: 0 };
  let offset = 0;
  let fragment = Buffer.alloc(0);
  function read() {
    const size = statSync(file).size;
    if (size === offset) return;
    if (size < offset || size - offset > initialBytes) {
      offset = Math.max(0, size - initialBytes);
      Object.assign(state, {
        progress: '',
        reply: '',
        tool: '',
        started: 0,
        turnId: undefined,
        ended: false,
        interrupted: false,
      });
      if (offset) seedTurn(rolloutId, offset, state);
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
