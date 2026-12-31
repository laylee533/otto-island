import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { preview } from '../progress.mjs';
import { strings } from '../strings.mjs';

const run = promisify(execFile);
const windows = process.platform === 'win32';
const localApps = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
const cli =
  [
    process.env.CODEXHOST_CLI_PATH,
    process.env.CODEXHOST_LAUNCHER_EXECUTABLE,
    windows
      ? join(localApps, 'Programs', 'codexhost', 'bin', 'codexhost.exe')
      : join(homedir(), '.local/bin/codexhost'),
    process.platform === 'darwin' && '/Applications/codexhost.app/Contents/MacOS/codexhost',
  ].find((file) => file && existsSync(file)) || (windows ? 'codexhost.exe' : 'codexhost');

export async function hostCommand(args, signal, input, timeout = 12000) {
  const env = { ...process.env };
  // A desktop launch can inherit shell context. New chats belong to the local
  // client, never to a thread that happened to launch the shell.
  if (args[0] === 'delegate' || args[0] === 'harness') {
    for (const name of Object.keys(env)) {
      if (
        /(^|_)CODEXHOST_(THREAD_ID|RUNTIME_TOKEN|RUNTIME_ENDPOINT)$/.test(name) ||
        name === 'CODEX_THREAD_ID'
      )
        delete env[name];
    }
  }
  const job = run(cli, [...args, '--format', 'json'], {
    env,
    timeout,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
    signal,
  });
  if (input !== undefined) {
    // A CLI that exits early reports its error via the process result.
    job.child.stdin?.on('error', () => {});
    job.child.stdin?.end(input);
  }
  const { stdout } = await job;
  return JSON.parse(stdout);
}

// The latest turn is the only result accessible via the local read command.
export async function readResult(id, turnId, signal) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id)) return;
  const delays = [0, 450, 1200];
  for (const [attempt, wait] of delays.entries()) {
    if (wait) await delay(wait, undefined, { signal });
    let data;
    try {
      data = await hostCommand(['thread', 'read', id], signal, undefined, 2500);
    } catch (error) {
      // The host may briefly report an unavailable thread while persisting a fast turn.
      if (signal.aborted || !Number.isInteger(error.code) || attempt === delays.length - 1) throw error;
      continue;
    }
    if (data.threadId !== id || (turnId && data.turn?.turnId && data.turn.turnId !== turnId)) return;
    if (turnId && !data.turn?.turnId) continue;
    if (data.status === 'completed' && data.result?.text) {
      return { title: data.title?.trim(), text: preview(data.result.text) };
    }
  }
}

// One system AppKit process per active window. The child sees only the display
// payload. It exits on EOF even if the extension backend is killed abruptly.
export function createPanel(ctx, openSession, hover, icons, compose, onPanelLost) {
  const sent = new Set();
  let activeShortcut, pendingCheck;
  let child,
    ready = false,
    retryAt = 0;
  function stop() {
    if (!child) return;
    const current = child;
    child = undefined;
    activeShortcut = undefined;
    pendingCheck?.finish(false);
    ready = false;
    hover(false);
    current.stdin.end();
    const force = setTimeout(() => current.kill(), 700);
    force.unref();
    current.once('exit', () => clearTimeout(force));
  }
  // Check a new binding in the live AppKit process before persisting it in CH.
  function checkShortcut(binding) {
    if (!ready || !child?.stdin.writable || pendingCheck) return false;
    if (binding.name === activeShortcut) return true;
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(false), 1800);
      function finish(ok) {
        clearTimeout(timer);
        pendingCheck = undefined;
        resolve(ok);
      }
      pendingCheck = { name: binding.name, finish };
      child.stdin.write(JSON.stringify({ checkShortcut: binding }) + '\n');
    });
  }
  function update(payload) {
    if (!child || !child.stdin.writable) return;
    const message = { ...JSON.parse(payload), strings };
    // Send each image once per panel process, independently of progress updates.
    for (const { icon } of message.sessions) {
      if (!icon || sent.has(icon)) continue;
      const bytes = icons.get(icon).bytes;
      child.stdin.write(JSON.stringify({ icon, image: bytes.toString('base64') }) + '\n');
      sent.add(icon);
    }
    child.stdin.write(JSON.stringify(message) + '\n');
  }
  async function show(payload) {
    if (process.platform !== 'darwin' || Date.now() < retryAt) return false;
    if (child) return ready;
    const proc = spawn(
      '/usr/bin/osascript',
      ['-l', 'JavaScript', join(ctx.extensionDir, 'macOS', 'panel.js')],
      {
        stdio: ['pipe', 'pipe', 'ignore'],
        env: { PATH: '/usr/bin:/bin', HOME: homedir() },
      },
    );
    child = proc;
    sent.clear();
    return new Promise((resolve) => {
      const timeout = setTimeout(failed, 2500);
      function failed(reason) {
        clearTimeout(timeout);
        if (child === proc) {
          const wasReady = ready;
          retryAt = Date.now() + 60000;
          stop();
          if (wasReady) onPanelLost?.();
          console.warn(
            'Otto Island: using the standard window after a native panel error',
            reason?.code || proc.signalCode || proc.exitCode || 'startup',
          );
        }
        resolve(false);
      }
      proc.once('error', failed);
      proc.once('close', failed);
      proc.stdin.on('error', failed);
      proc.stdout.setEncoding('utf8');
      let buffer = '';
      proc.stdout.on('data', (chunk) => {
        if (child !== proc) return;
        buffer += chunk;
        if (buffer.length > 8192) return failed();
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          try {
            const {
              shown,
              open,
              hovering,
              write,
              shortcutReady: registered,
              shortcutName,
              checked,
              available,
            } = JSON.parse(line);
            if (checked && pendingCheck?.name === checked) pendingCheck.finish(available === true);
            if (typeof registered === 'boolean') {
              activeShortcut = registered ? shortcutName : undefined;
            }
            if (typeof hovering === 'boolean') hover(hovering);
            if (shown) {
              clearTimeout(timeout);
              ready = true;
              resolve(true);
            }
            if (open) openSession(open).catch(() => console.warn('Could not open session'));
            if (write) compose(write);
          } catch {
            return failed();
          }
        }
      });
      update(payload);
    });
  }
  return {
    show,
    stop,
    update,
    checkShortcut,
    get shortcutReady() {
      return !!child && !!activeShortcut;
    },
    get ready() {
      return ready;
    },
  };
}
