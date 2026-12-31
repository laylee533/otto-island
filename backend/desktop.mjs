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
    windows
      ? join(localApps, 'Programs', 'codexhost', 'bin', 'codexhost.exe')
      : join(homedir(), '.local/bin/codexhost'),
    process.platform === 'darwin' && '/Applications/codexhost.app/Contents/MacOS/codexhost',
  ].find((file) => file && existsSync(file)) || (windows ? 'codexhost.exe' : 'codexhost');

// The latest turn is the only result accessible via the local read command.
export async function readResult(id, turnId, signal) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id)) return;
  const delays = [0, 450, 1200];
  for (const [attempt, wait] of delays.entries()) {
    if (wait) await delay(wait, undefined, { signal });
    let data;
    try {
      const { stdout } = await run(cli, ['thread', 'read', id, '--format', 'json'], {
        timeout: 2500,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        signal,
      });
      data = JSON.parse(stdout);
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
export function createPanel(ctx, openSession, hover, icons) {
  const sent = new Set();
  let child,
    ready = false,
    retryAt = 0;
  function stop() {
    if (!child) return;
    const current = child;
    child = undefined;
    ready = false;
    hover(false);
    current.stdin.end();
    const force = setTimeout(() => current.kill(), 700);
    force.unref();
    current.once('exit', () => clearTimeout(force));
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
          retryAt = Date.now() + 60000;
          stop();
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
            const { shown, open, hovering } = JSON.parse(line);
            if (typeof hovering === 'boolean') hover(hovering);
            if (shown) {
              clearTimeout(timeout);
              ready = true;
              resolve(true);
            }
            if (open) openSession(open).catch(() => console.warn('Could not open session'));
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
    get ready() {
      return ready;
    },
  };
}
