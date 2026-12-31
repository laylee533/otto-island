// Carbon key codes refer to physical positions, just like KeyboardEvent.code.
const keys = new Map();
function addKeys(labels, codes) {
  labels.forEach((label, i) => {
    const code = /^[A-Z]$/.test(label) ? 'Key' + label : /^\d$/.test(label) ? 'Digit' + label : label;
    keys.set(label.toLowerCase(), { label, code, keyCode: codes[i] });
  });
}
addKeys(
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  [0, 11, 8, 2, 14, 3, 5, 4, 34, 38, 40, 37, 46, 45, 31, 35, 12, 15, 1, 17, 32, 9, 13, 7, 16, 6],
);
addKeys([...'0123456789'], [29, 18, 19, 20, 21, 23, 22, 26, 28, 25]);
addKeys(
  Array.from({ length: 20 }, (_, i) => 'F' + (i + 1)),
  [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90],
);
addKeys(
  [
    'Space',
    'Enter',
    'Tab',
    'Backspace',
    'Delete',
    'Home',
    'End',
    'PageUp',
    'PageDown',
    'ArrowLeft',
    'ArrowRight',
    'ArrowDown',
    'ArrowUp',
  ],
  [49, 36, 48, 51, 117, 115, 119, 116, 121, 123, 124, 125, 126],
);
const punctuation = {
  '-': ['Minus', 27],
  '=': ['Equal', 24],
  '[': ['BracketLeft', 33],
  ']': ['BracketRight', 30],
  '\\': ['Backslash', 42],
  ';': ['Semicolon', 41],
  "'": ['Quote', 39],
  '`': ['Backquote', 50],
  ',': ['Comma', 43],
  '.': ['Period', 47],
  '/': ['Slash', 44],
};
for (const [label, code] of Object.values(punctuation)) addKeys([label], [code]);
const modifiers = { Ctrl: 'ctrlKey', Alt: 'altKey', Shift: 'shiftKey', Cmd: 'metaKey' };
const aliases = new Map([
  ['ctrl', 'Ctrl'],
  ['control', 'Ctrl'],
  ['alt', 'Alt'],
  ['option', 'Alt'],
  ['opt', 'Alt'],
  ['shift', 'Shift'],
  ['cmd', 'Cmd'],
  ['command', 'Cmd'],
  ['meta', 'Cmd'],
  ['win', 'Cmd'],
  ['空格', 'space'],
  ['return', 'enter'],
  ...Object.entries(punctuation).map(([symbol, [label]]) => [symbol, label.toLowerCase()]),
]);
export const defaults = { shortcut: 'Option+Space', localShortcut: 'Ctrl+Shift+Space' };

// null disables the shortcut. undefined marks an invalid combination.
export function parseShortcut(value) {
  if (typeof value !== 'string' || value.length > 100) return;
  const text = value.trim().toLowerCase();
  if (!text || text === 'off' || text === '关闭') return null;
  const parts = text
    .replaceAll('⌘', ' cmd ')
    .replaceAll('⌥', ' alt ')
    .replaceAll('⌃', ' ctrl ')
    .replaceAll('⇧', ' shift ')
    .trim()
    .split(/\s*\+\s*|\s+/);
  const flags = new Set();
  let key;
  for (const part of parts) {
    const token = aliases.get(part) || part;
    if (Object.hasOwn(modifiers, token) && !flags.has(token)) flags.add(token);
    else if (!key && keys.has(token)) key = keys.get(token);
    else return;
  }
  if (!key || !flags.size || (flags.size === 1 && flags.has('Shift'))) return;
  const names = Object.keys(modifiers).filter((name) => flags.has(name));
  return {
    name: [...names, key.label].join('+'),
    code: key.code,
    keyCode: key.keyCode,
    ctrlKey: flags.has('Ctrl'),
    altKey: flags.has('Alt'),
    shiftKey: flags.has('Shift'),
    metaKey: flags.has('Cmd'),
  };
}

// v1.6.0 saved the identifiers from a three-choice menu.
export function globalShortcut(value) {
  if (value === 'option') return defaults.shortcut;
  if (value === 'shiftOption') return 'Option+Shift+Space';
  return value;
}

export function recordedShortcut(event) {
  const key = [...keys.values()].find((k) => k.code === event.code);
  if (!key) return;
  const names = Object.keys(modifiers).filter((name) => event[modifiers[name]]);
  return parseShortcut([...names, key.label].join('+'));
}
