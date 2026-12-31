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
              json_extract(item_json,'$.server') AS server,
              coalesce(json_extract(item_json,'$.commandActions[#-1].path'),json_extract(item_json,'$.changes[0].path'),json_extract(item_json,'$.path')) AS path,
              json_extract(item_json,'$.command') AS command
       FROM thread_items WHERE thread_id=? AND turn_id=? AND item_type IN
       ('commandExecution','fileChange','imageView','imageGeneration','webSearch','mcpToolCall')
       ORDER BY rollout_ordinal DESC LIMIT 1`,
      )
      .get(rolloutId, turn.turn_id);
    if (last) updateAction(state, last);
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
      if (item.server === 'cua_repl') return 'interface';
      if (['query', 'execute_sql', 'query_database'].includes(item.tool)) return 'query';
      return 'tool';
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

// Only publish a basename or a known command category, never arbitrary arguments.
function shortName(path) {
  if (typeof path !== 'string' || /[\x00-\x1f?#]/.test(path)) return '';
  const name = path.split(/[\\/]/).pop();
  if (!name || name === '.' || name === '..' || name.startsWith('.env')) return '';
  return name.slice(0, 64);
}
function commandAction(command) {
  if (Array.isArray(command)) {
    const shell = ['-c', '-lc', '-Command'].includes(command[1]);
    command = shell ? command[2] : command.join(' ');
  }
  if (typeof command !== 'string') return 'command';
  const [program, ...args] = command.trim().split(/\s+/, 5);
  const executable = shortName(program).replace(/\.exe$/i, '');
  const task = args[0] === 'run' ? args[1] : args[0];
  if (
    ['pytest', 'vitest', 'jest', 'ctest'].includes(executable) ||
    (executable === 'node' && args.includes('--test')) ||
    (['python', 'python3'].includes(executable) &&
      args[0] === '-m' &&
      ['pytest', 'unittest'].includes(args[1]))
  )
    return 'test';
  if (
    [
      'npm',
      'pnpm',
      'yarn',
      'bun',
      'cargo',
      'go',
      'make',
      'mvn',
      'gradle',
      'gradlew',
      'dotnet',
      'swift',
    ].includes(executable)
  ) {
    if (/^test($|:)/.test(task)) return 'test';
    if (/^(build|compile|package)($|:)/.test(task)) return 'build';
    if (['lint', 'check', 'typecheck'].includes(task)) return 'lint';
  }
  return 'command';
}
function updateAction(state, item) {
  const tool = itemAction(item);
  if (!tool) return;
  const action = item.parsed_cmd?.at?.(-1) || item.commandActions?.at?.(-1);
  let path;
  if (tool === 'read' || tool === 'list') path = action?.path || action?.name || item.path;
  if (tool === 'image') path = item.path;
  if (tool === 'editing')
    path = Array.isArray(item.changes)
      ? item.changes[0]?.path
      : Object.keys(item.changes || {})[0] || item.path;
  state.target = shortName(path);
  state.tool =
    tool === 'command' ? commandAction(action?.cmd || action?.command || item.command) : tool;
}
function parseArgs(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
function updatePlan(state, steps) {
  if (!Array.isArray(steps)) return;
  if (!steps.length) {
    state.plan = undefined;
    return;
  }
  let done = 0,
    step = '';
  for (const entry of steps) {
    const text = entry?.step ?? entry?.content;
    if (typeof text !== 'string') return;
    if (entry.status === 'completed') done++;
    else if (entry.status === 'inProgress' || entry.status === 'in_progress')
      step = preview(text).slice(0, 100);
    else if (entry.status !== 'pending') return;
  }
  state.plan = { done, total: steps.length, step };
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
      state.plan = undefined;
      state.target = '';
      state.tool = '';
      state.interrupted = false;
      state.ended = false;
    } else if (!state.ended && (p.type === 'item_started' || p.type === 'item_completed')) {
      if (state.turnId && p.turn_id && p.turn_id !== state.turnId) return;
      updateAction(state, p.item);
      if (p.item?.type === 'Plan' || p.item?.type === 'PlanUpdate') updatePlan(state, p.item.plan);
    } else if (!state.ended && ['turn_plan_updated', 'plan_update'].includes(p.type)) {
      if (state.turnId && p.turn_id && p.turn_id !== state.turnId) return;
      updatePlan(state, p.plan);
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
    if (p.name === 'update_plan' || p.name === 'todo_write') {
      const args = parseArgs(p.arguments ?? p.input);
      updatePlan(state, args?.plan || args?.todos);
      return;
    }
    const tool = callAction(p);
    if (!tool) return;
    const args = parseArgs(p.arguments);
    state.tool = tool === 'command' ? commandAction(args?.cmd) : tool;
    state.target = ['read', 'list', 'image', 'editing'].includes(tool)
      ? shortName(args?.file_path || args?.path)
      : '';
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
        target: '',
        plan: undefined,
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
      const { progress, tool, started, target, plan, turnId } = state;
      try {
        read();
        if (
          progress !== state.progress ||
          tool !== state.tool ||
          started !== state.started ||
          target !== state.target ||
          plan !== state.plan ||
          turnId !== state.turnId
        )
          changed(turnId !== state.turnId);
      } catch {
        failed();
      }
    }, 60);
  });
  watcher.on('error', failed);
  try {
    read();
    // A running session can be attached just before its new task_started line is flushed.
    // Never display the previous turn's reply, action or plan during that gap.
    if (state.ended) {
      state.started = 0;
      state.progress = state.reply = state.target = state.tool = '';
      state.plan = state.turnId = undefined;
      state.interrupted = false;
    }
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
