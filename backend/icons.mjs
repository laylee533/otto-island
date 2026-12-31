import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';

// CH validates the vector paths, view box and colors in the Harness descriptor.
function vectorImage({ paths, viewBox, color }) {
  const shapes = paths.map(({ d, fill = color, fillRule = 'nonzero' }) => {
    const ink = fill === 'currentColor' ? '#f2f4fa' : fill;
    return `<path fill="${ink}" fill-rule="${fillRule}" d="${d}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${shapes.join('')}</svg>`;
  return { type: 'image/svg+xml', bytes: Buffer.from(svg) };
}

async function loadIcon(ctx, id, names) {
  // Native Codex has a reserved ID but no icon in CH's Harness descriptor.
  if (id === 'codex') {
    const launcher = process.env.CODEXHOST_LAUNCHER_EXECUTABLE;
    const roots = [dirname(dirname(process.execPath))];
    if (launcher && isAbsolute(launcher)) {
      const root = dirname(dirname(launcher));
      roots.unshift(join(root, 'Resources'), root);
    }
    const path = roots.map((root) => join(root, 'app', 'web', 'codex.png')).find(existsSync);
    if (path) return { type: 'image/png', bytes: await readFile(path) };
  }
  const descriptor = await ctx.harnesses?.describe(id);
  if (descriptor?.name) names.set(id, descriptor.name);
  if (descriptor?.iconStyle?.vector) return vectorImage(descriptor.iconStyle.vector);
  const match = /^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,(.+)$/.exec(descriptor?.icon);
  if (match) return { type: match[1], bytes: Buffer.from(match[2], 'base64') };
}

export function agentIcons(ctx, changed) {
  const names = new Map([['codex', 'Codex']]);
  const cache = new Map();
  const loading = new Map();
  const maxPending = 16; // CH's independent Harness metadata IPC limit.
  return {
    get: (id) => cache.get(id),
    async describe(id) {
      this.lookup(id);
      await loading.get(id);
      return { name: names.get(id) || id, icon: cache.get(id) ? id : undefined };
    },
    lookup(id) {
      if (!id || !/^[a-z][a-z0-9._-]{0,127}$/.test(id)) return;
      if (cache.has(id)) return cache.get(id) ? id : undefined;
      // Keep the first frame independent of metadata IPC, even after a bulk restore.
      if (loading.size >= maxPending) return;
      cache.set(id, null);
      const task = loadIcon(ctx, id, names)
        .then((icon) => cache.set(id, icon))
        .catch(() => cache.set(id, null))
        .finally(() => {
          loading.delete(id);
          changed();
        });
      loading.set(id, task);
    },
  };
}
