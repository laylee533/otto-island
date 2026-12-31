import { defaults, parseShortcut, recordedShortcut } from './shortcuts.mjs';

const params = new URLSearchParams(location.hash.slice(1));
const key = params.get('key');
const language = params.get('language');
const mode = params.get('mode');
const zh = language === 'zh' || (language === 'auto' && navigator.language.startsWith('zh'));
document.documentElement.lang = zh ? 'zh-CN' : 'en';
const t = zh
  ? {
      title: '快速消息',
      shortcuts: '快捷键',
      shortcut: 'macOS 全局',
      localShortcut: 'CH 窗口内',
      record: '请按组合键…',
      help: '点击按键录制新组合，按 Esc 取消录制。',
      badShortcut: '请用 Ctrl、Alt 或 Cmd 搭配主键，可加 Shift。',
      taken: '全局快捷键已被占用或不可用，请换一个组合。',
      duplicate: '两个快捷键相同，请更换其中一个。',
      changed: '设置已在其他位置更新，请返回后重新打开。',
      off: '已关闭',
      disable: '关闭',
      restore: '恢复默认',
      save: '保存',
      saved: '快捷键已保存',
      recent: '最近的本机会话',
      search: '搜索会话、项目或 Agent',
      empty: '没有匹配的会话',
      untitled: '未命名会话',
      loading: '正在读取…',
      send: '发送',
      queue: '忙时排队',
      steer: '立即调整',
      delivery: '发送方式',
      warn: '部分 Agent 会停止当前任务，再按新消息执行。',
      placeholder: '输入消息…',
      hint: '⌘ / Ctrl + Enter 发送',
      submitting: '正在提交…',
      queued: '已排队，当前任务结束后处理',
      sent: 'CH 已接收消息',
      answered: '回答已提交',
      close: '关闭',
      back: '返回',
      retry: '重新读取',
      open: '前往会话 ↗',
      confirm: '提交回答',
      other: '其他',
      text: '输入回答…',
      multiple: '多选',
      optional: '选填',
      stale: '这条请求已处理或失效，请重新读取。',
      unavailable: '暂时无法处理，请在 CH 中查看。',
      invalid: '请检查填写内容和选项。',
      full: '会话队列已满，请稍后发送。',
      busy: '会话正在处理其他请求。',
      uncertain: '提交结果未知，请在 CH 查看后再决定是否重发。',
      noQuestions: '没有可在岛上回答的问题，请在 CH 中查看。',
      active: '执行中',
      discard: '放弃草稿？',
      keep: '继续编辑',
      drop: '放弃',
    }
  : {
      title: 'Quick message',
      shortcuts: 'Keyboard shortcuts',
      shortcut: 'macOS global',
      localShortcut: 'Inside CH',
      record: 'Press a shortcut…',
      help: 'Click a shortcut to record. Press Esc to cancel recording.',
      badShortcut: 'Combine Ctrl, Alt or Cmd with a key. Shift is optional.',
      taken: 'Global shortcut in use or unavailable. Choose another.',
      duplicate: 'Choose different shortcuts for each scope.',
      changed: 'Settings changed elsewhere. Go back and reopen this page.',
      off: 'Off',
      disable: 'Disable',
      restore: 'Restore defaults',
      save: 'Save',
      saved: 'Shortcuts saved',
      recent: 'Recent local sessions',
      search: 'Search sessions, projects or agents',
      empty: 'No matching sessions',
      untitled: 'Untitled session',
      loading: 'Loading…',
      send: 'Send',
      queue: 'Queue if busy',
      steer: 'Steer now',
      delivery: 'Delivery mode',
      warn: 'Some agents stop the current task and restart with your message.',
      placeholder: 'Write a message…',
      hint: '⌘ / Ctrl + Enter to send',
      submitting: 'Submitting…',
      queued: 'Queued for the next available turn',
      sent: 'Message accepted by CH',
      answered: 'Answer submitted',
      close: 'Close',
      back: 'Back',
      retry: 'Reload',
      open: 'Open in CH ↗',
      confirm: 'Submit answer',
      other: 'Other',
      text: 'Enter your answer…',
      multiple: 'Select all that apply',
      optional: 'Optional',
      stale: 'This request has closed or expired. Reload to check.',
      unavailable: 'Unavailable. Check this session in CH.',
      invalid: 'Check your answers and selections.',
      full: 'Mailbox full. Try later.',
      busy: 'Another request is in progress.',
      uncertain: 'Delivery unknown. Check CH before resending.',
      noQuestions: 'No supported questions here. Check this session in CH.',
      active: 'Running',
      discard: 'Discard draft?',
      keep: 'Keep editing',
      drop: 'Discard',
    };
const get = (id) => document.getElementById(id);
const content = get('content'),
  note = get('note'),
  actions = get('actions'),
  back = get('back'),
  close = get('close');
const keyboard = button(zh ? '快捷键' : 'Shortcuts', shortcuts, 'keyboard');
keyboard.title = t.shortcuts;
keyboard.setAttribute('aria-label', t.shortcuts);
close.before(keyboard);
close.title = t.close;
back.title = t.back;
back.textContent = t.back;
close.setAttribute('aria-label', t.close);
let busy = false,
  dirty = false,
  finished = false,
  generation = 0,
  submit,
  timer,
  confirming = false;
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, run, cls) {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = run;
  return b;
}
function status(message = '', error = false) {
  note.textContent = message;
  note.classList.toggle('error', error);
}
async function request(action, args = {}) {
  const res = await fetch('editor/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...args, key }),
  });
  if (!res.ok) throw new Error();
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}
function reset(title, detail, goBack) {
  clearTimeout(timer);
  generation++;
  dirty = false;
  submit = undefined;
  confirming = false;
  get('title').textContent = title;
  get('detail').textContent = detail;
  back.hidden = !goBack;
  back.onclick = goBack ? () => cancel(goBack) : null;
  close.hidden = !!goBack;
  keyboard.hidden = true;
  content.oninput = null;
  content.replaceChildren();
  actions.replaceChildren();
  status();
  content.scrollTop = 0;
}
async function leave(action = 'close') {
  clearTimeout(timer);
  try {
    await request(action);
  } catch {
    finished = false;
    close.disabled = back.disabled = false;
    status(t.unavailable, true);
  }
}
function cancel(next) {
  if (busy || finished || confirming) return;
  if (!dirty) {
    next();
    return;
  }
  confirming = true;
  const buttons = [...actions.children],
    message = note.textContent;
  status(t.discard);
  actions.replaceChildren(
    button(t.keep, () => {
      confirming = false;
      actions.replaceChildren(...buttons);
      status(message);
    }),
    button(
      t.drop,
      () => {
        dirty = false;
        confirming = false;
        next();
      },
      'danger',
    ),
  );
}
close.onclick = () => cancel(leave);
window.onkeydown = (event) => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (!event.repeat) (back.hidden ? close : back).click();
  }
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && submit) {
    event.preventDefault();
    if (!event.repeat) submit.click();
  }
};
function showError(e, write = false) {
  status(t[e.message] || (write ? t.uncertain : t.unavailable), true);
}
function commit(label, action, values) {
  submit = button(
    label,
    async () => {
      if (busy || finished || confirming) return;
      const params = values();
      if (!params) return;
      busy = true;
      status(t.submitting);
      content.inert = actions.inert = back.disabled = close.disabled = true;
      try {
        const { receipt } = await request(action, params);
        if (!['sent', 'queued', 'answered'].includes(receipt)) throw new Error();
        dirty = false;
        finished = true;
        clearTimeout(timer);
        status(t[receipt]);
        setTimeout(leave, 1150);
      } catch (e) {
        showError(e, true);
        if (e.message === 'stale' || !Object.hasOwn(t, e.message) || e.message === 'uncertain') {
          submit.disabled = true;
          if (action === 'answer') actions.append(button(t.retry, () => cancel(start)));
        }
      } finally {
        busy = false;
        if (!finished) content.inert = actions.inert = back.disabled = close.disabled = false;
      }
    },
    'primary',
  );
  actions.append(submit);
}
function name(row) {
  return row.title || row.project || t.untitled;
}
function context(row) {
  return [row.project !== row.title && row.project, row.harness, row.duplicate && row.id.slice(-8)]
    .filter(Boolean)
    .join(' · ');
}
function icon(row) {
  const host = el('span', Array.from(row.harness || '↗')[0].toUpperCase(), 'icon');
  if (row.icon) {
    const image = new Image();
    image.alt = '';
    image.onload = () => host.replaceChildren(image);
    image.src = 'icons/' + encodeURIComponent(row.icon);
  }
  return host;
}
let searchTerm = '';
async function shortcuts() {
  reset(t.shortcuts, t.title, start);
  const token = generation;
  status(t.loading);
  let result;
  try {
    result = await request('shortcuts');
  } catch (e) {
    if (generation === token) showError(e);
    return;
  }
  if (generation !== token) return;
  const previous = result.values;
  const values = { ...previous };
  const mac = navigator.platform.startsWith('Mac');
  const keys = Object.keys(values).reverse();
  const refresh = [];
  const restore = button(t.restore, () => {
    for (const field of keys) values[field] = defaults[field];
    update();
  });
  const save = button(
    t.save,
    async () => {
      if (busy || confirming) return;
      busy = content.inert = actions.inert = back.disabled = close.disabled = true;
      status(t.submitting);
      try {
        const saved = await request('saveShortcuts', { previous, values });
        Object.assign(previous, saved.values);
        Object.assign(values, saved.values);
        result.ready = true;
        update();
        status(t.saved);
      } catch (e) {
        showError(e);
      } finally {
        busy = content.inert = actions.inert = back.disabled = close.disabled = false;
      }
    },
    'primary',
  );
  actions.append(restore, save);
  function update() {
    for (const render of refresh) render();
    dirty = keys.some((field) => previous[field] !== values[field]);
    const invalid = keys.some((field) => parseShortcut(values[field]) === undefined);
    const global = parseShortcut(values.shortcut);
    const duplicate = global && global.name === parseShortcut(values.localShortcut)?.name;
    const retry = global && !result.ready;
    save.disabled = (!dirty && !retry) || invalid || !!duplicate;
    if (invalid) status(t.badShortcut, true);
    else if (duplicate) status(t.duplicate, true);
    else if (!dirty && retry) status(t.taken, true);
    else status(t.help);
  }
  for (const field of keys) {
    const row = el('div', undefined, 'shortcut');
    const name = el('strong', t[field]);
    const record = button('', () => {
      record.focus();
      record.classList.add('recording');
      record.textContent = t.record;
      status(t.badShortcut);
    });
    const disable = button(t.disable, () => {
      values[field] = 'off';
      update();
    });
    disable.setAttribute('aria-label', t.disable + ' ' + t[field]);
    row.append(name, record, disable);
    content.append(row);
    function render() {
      const binding = parseShortcut(values[field]);
      const label = binding
        ? binding.name
            .replace('Alt', mac ? 'Option' : 'Alt')
            .replace('Cmd', mac ? 'Cmd' : 'Win')
            .split('+')
            .join(' + ')
        : binding === null
          ? t.off
          : values[field];
      record.textContent = label;
      record.setAttribute('aria-label', t[field] + ' ' + label);
      record.classList.remove('recording');
      disable.disabled = binding === null;
    }
    refresh.push(render);
    record.onblur = () => {
      if (record.classList.contains('recording')) update();
    };
    record.onkeydown = (event) => {
      if (!record.classList.contains('recording')) return;
      event.stopPropagation();
      if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) return;
      event.preventDefault();
      if (event.repeat || event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') return update();
      if (['Control', 'Shift', 'Meta', 'Alt'].includes(event.key)) return;
      const binding = recordedShortcut(event);
      if (!binding) return status(t.badShortcut, true);
      values[field] = binding.name;
      update();
    };
  }
  update();
}

function recent(rows, scrollTop = 0) {
  reset(t.title, t.recent);
  keyboard.hidden = false;
  for (const row of rows)
    row.duplicate = rows.some(
      (other) =>
        other !== row &&
        name(row) === name(other) &&
        row.project === other.project &&
        row.harness === other.harness,
    );
  const search = el('input');
  search.type = 'search';
  search.placeholder = t.search;
  search.value = searchTerm;
  const list = el('div', undefined, 'sessions');
  content.append(search, list);
  const update = () => {
    searchTerm = search.value;
    const term = searchTerm.trim().toLowerCase();
    list.replaceChildren();
    for (const row of rows) {
      if (![name(row), context(row)].join(' ').toLowerCase().includes(term)) continue;
      const entry = button(
        '',
        () => {
          const offset = list.scrollTop;
          write(row, () => recent(rows, offset));
        },
        'thread',
      );
      const caption = el('span');
      caption.append(el('strong', name(row)), el('small', context(row)));
      const date = new Date(row.updated);
      const when =
        row.state === 'running'
          ? t.active
          : Number.isNaN(+date)
            ? ''
            : date.toLocaleDateString(zh ? 'zh-CN' : 'en', { month: 'short', day: 'numeric' });
      entry.append(icon(row), caption, el('small', when, row.state === 'running' ? 'active' : ''));
      list.append(entry);
    }
    if (!list.childElementCount) list.append(el('p', t.empty, 'empty'));
  };
  update();
  list.scrollTop = scrollTop;
  search.oninput = update;
  search.onkeydown = (event) => {
    if (
      event.key !== 'Enter' ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    event.preventDefault();
    if (!event.repeat) list.querySelector('button.thread')?.click();
  };
  search.focus();
}
function deliveryMenu() {
  const group = el('div', undefined, 'delivery');
  const menu = el('div', undefined, 'options');
  menu.id = 'delivery-options';
  menu.hidden = true;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', t.delivery);
  const trigger = button(t.queue, () => toggle(menu.hidden));
  trigger.value = 'mailbox';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-controls', menu.id);
  trigger.setAttribute('aria-expanded', 'false');
  function toggle(open) {
    menu.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('[aria-checked="true"]').focus();
  }
  for (const [value, caption] of [
    ['mailbox', t.queue],
    ['steer', t.steer],
  ]) {
    const item = button(caption, () => {
      trigger.value = value;
      trigger.textContent = caption;
      for (const option of menu.children) option.setAttribute('aria-checked', String(option === item));
      status(value === 'steer' ? t.warn : t.hint);
      toggle(false);
      trigger.focus();
    });
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(value === trigger.value));
    item.tabIndex = -1;
    menu.append(item);
  }
  group.onkeydown = (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      event.stopPropagation();
      event.preventDefault();
      toggle(false);
      trigger.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (menu.hidden) toggle(true);
      else
        (event.target === menu.firstElementChild
          ? menu.lastElementChild
          : menu.firstElementChild
        ).focus();
    }
  };
  group.addEventListener('focusout', (event) => {
    if (!group.contains(event.relatedTarget)) toggle(false);
  });
  // WebKit does not focus a button on pointer down. Keep the menu open through click.
  group.onmousedown = (event) => event.preventDefault();
  group.append(trigger, menu);
  actions.append(group);
  return trigger;
}

function write(row, goBack = () => leave('back')) {
  reset(name(row), context(row), goBack);
  const text = el('textarea');
  text.placeholder = t.placeholder;
  content.append(text);
  const delivery = deliveryMenu();
  commit(t.send, 'send', () => ({ id: row.id, mode: delivery.value, text: text.value }));
  text.oninput = () => {
    dirty = !!text.value.trim();
    submit.disabled = !dirty;
  };
  text.oninput();
  status(t.hint);
  text.focus();
}
function promptField(field, index) {
  const block = el('fieldset'),
    label = el('legend', field.prompt);
  if (field.multiple) label.append(el('small', t.multiple));
  if (field.optional) label.append(el('small', t.optional));
  block.append(label);
  const picks = [];
  function choice(option) {
    const item = el('label'),
      input = el('input');
    input.type = field.multiple ? 'checkbox' : 'radio';
    input.name = 'field' + index;
    const caption = el('span', option.label);
    if (option.description) caption.append(el('small', option.description));
    item.append(input, caption);
    block.append(item);
    return input;
  }
  for (const option of field.options) picks.push(choice(option));
  const other = field.options.length && field.other ? choice({ label: t.other }) : undefined;
  let text;
  if (!field.options.length || other) {
    text = el('textarea');
    text.placeholder = t.text;
    text.rows = 2;
    block.append(text);
    if (other) {
      text.hidden = true;
      block.onchange = () => {
        text.hidden = !other.checked;
        if (other.checked) text.focus();
      };
    }
  }
  content.append(block);
  return () => {
    const selected = field.options.filter((_, i) => picks[i].checked).map((o) => o.label);
    const free = text && (!other || other.checked);
    if (free && text.value.trim()) selected.push(text.value.trim());
    if ((!field.optional && !selected.length) || (other?.checked && !text.value.trim())) {
      block.scrollIntoView({ block: 'nearest' });
      (free ? text : picks[0])?.focus();
      return null;
    }
    return selected;
  };
}
async function questions(row) {
  reset(name(row), context(row), () => leave('back'));
  const token = generation;
  status(t.loading);
  const reload = button(t.retry, () => cancel(() => questions(row)));
  const open = button(t.open, () => cancel(() => request('open').catch((e) => showError(e))));
  actions.append(open);
  try {
    const { questions: items } = await request('questions', { id: row.id });
    if (generation !== token) return;
    if (!items.length) {
      status(t.noQuestions);
      actions.append(reload);
      return;
    }
    const item = items[0];
    const readers = item.fields.map(promptField);
    content.oninput = () => {
      dirty = true;
    };
    status();
    commit(t.confirm, 'answer', () => {
      const values = readers.map((read) => read());
      if (values.includes(null)) {
        status(t.invalid, true);
        return;
      }
      return { id: row.id, item, values };
    });
    const check = async () => {
      if (generation !== token || finished) return;
      if (!busy && !confirming) {
        try {
          const current = await request('questions', { id: row.id });
          if (generation !== token || busy || finished) return;
          if (!current.questions.some((q) => JSON.stringify(q) === JSON.stringify(item))) {
            if (!dirty && current.questions.length) return questions(row);
            if (!dirty) return leave();
            submit.disabled = true;
            status(t.stale, true);
            actions.replaceChildren(open, reload);
            return;
          }
        } catch {
          /* Submit always checks the interaction again. */
        }
      }
      if (!finished && token === generation) timer = setTimeout(check, 5000);
    };
    timer = setTimeout(check, 5000);
  } catch (e) {
    showError(e);
    actions.append(reload);
  }
}
async function start() {
  reset(t.title, '', mode === 'recent' ? undefined : () => leave('back'));
  const token = generation;
  keyboard.hidden = mode !== 'recent';
  status(t.loading);
  try {
    const { targets } = await request('list');
    if (token !== generation) return;
    if (mode === 'recent') recent(targets);
    else if (mode === 'answer') await questions(targets[0]);
    else write(targets[0]);
  } catch (e) {
    if (token !== generation) return;
    showError(e);
    actions.append(button(t.retry, start));
  }
}
// Keep the previous screen visible until the reply is ready for input.
const startup = start();
if (mode === 'reply') await startup;
await request('ready').catch(() => status(t.unavailable, true));
