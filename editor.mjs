import { defaults, parseShortcut, recordedShortcut } from './shortcuts.mjs';

const params = new URLSearchParams(location.hash.slice(1));
const key = params.get('key');
const language = params.get('language');
const mode = params.get('mode');
const creating = mode === 'new';
const goBack = creating && !params.has('fromList') ? undefined : () => leave('back');
const zh = language === 'zh' || (language === 'auto' && navigator.language.startsWith('zh'));
document.documentElement.lang = zh ? 'zh-CN' : 'en';
const t = zh
  ? {
      title: '新会话',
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
      saveFailed: '未能记住本次选择',
      workspace: '无法创建工作目录，请检查 CH 的无项目目录设置。',
      agentMissing: 'Agent 暂不可用，请切换或重试。',
      model: '模型',
      thinking: '思考强度',
      automatic: '默认',
      loadFailed: '读取失败，请重试。',
      levels: {
        off: '关闭',
        none: '无',
        minimal: '最低',
        low: '低',
        medium: '中',
        high: '高',
        xhigh: '极高',
        max: '最高',
        ultra: '超高',
      },
      created: '已创建新会话',
      createdInBackground: '已创建，请在 CH 查看新会话。',
      workspaceLabel: '独立工作目录',
      firstMessage: '输入第一条消息…',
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
      discard: '放弃草稿？',
      keep: '继续编辑',
      drop: '放弃',
    }
  : {
      title: 'New session',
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
      saveFailed: 'Could not save these choices',
      workspace: 'Check the projectless workspace folder in CH.',
      agentMissing: 'Agent unavailable. Switch or retry.',
      model: 'Model',
      thinking: 'Thinking',
      automatic: 'Default',
      loadFailed: 'Could not load options. Try again.',
      created: 'Session started',
      createdInBackground: 'Session created. Open CH to view it.',
      workspaceLabel: 'Separate workspace',
      firstMessage: 'Write your first message…',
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
const keyboard = button(
  zh ? '快捷键' : 'Shortcuts',
  () => {
    if (!busy && !confirming && !finished) shortcuts();
  },
  'keyboard',
);
keyboard.title = t.shortcuts;
keyboard.setAttribute('aria-label', t.shortcuts);
close.before(keyboard);
close.title = t.close;
back.title = t.back;
back.setAttribute('aria-label', t.back);
back.textContent = t.back;
close.setAttribute('aria-label', t.close);
let busy = false,
  dirty = false,
  finished = false,
  generation = 0,
  submit,
  timer,
  confirming = false;
let draft = '';
let saving = Promise.resolve();
let switching;
const sendKeys = navigator.platform.startsWith('Mac') ? '⌘ ↵' : 'Ctrl + Enter';
const sendHint = zh ? sendKeys + ' 发送' : sendKeys + ' to send';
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
  note.classList.toggle('hint', message === sendHint);
  if (message === sendHint) note.replaceChildren(t.workspaceLabel, el('span', sendHint, 'keys'));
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
  document.body.classList.remove('compose');
  document.querySelector('header .agent')?.remove();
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
  keyboard.disabled = false;
  content.oninput = null;
  content.replaceChildren();
  actions.replaceChildren();
  status();
  content.scrollTop = 0;
}
async function leave(action = 'close') {
  clearTimeout(timer);
  lockForm(true);
  try {
    if (switching) await switching;
    await saving;
    await request(action);
  } catch {
    finished = false;
    lockForm(false);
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
  keyboard.disabled = true;
  const agent = document.querySelector('header .agent');
  if (agent) agent.inert = true;
  const buttons = [...actions.children],
    message = note.classList.contains('hint') ? sendHint : note.textContent;
  status(t.discard);
  actions.replaceChildren(
    button(t.keep, () => {
      confirming = keyboard.disabled = false;
      if (agent) agent.inert = false;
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
    if (!event.repeat && !document.querySelector('[aria-expanded="true"]')) submit.click();
  }
};
function showError(e, write = false) {
  status(t[e.message] || (write ? t.uncertain : t.unavailable), true);
}
function lockForm(locked) {
  content.inert = actions.inert = locked;
  const agent = document.querySelector('header .agent');
  if (agent) agent.inert = locked;
  keyboard.disabled = back.disabled = close.disabled = locked;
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
      lockForm(true);
      try {
        await saving;
        const { receipt, saved } = await request(action, params);
        if (!['sent', 'queued', 'answered', 'created', 'createdInBackground'].includes(receipt))
          throw new Error();
        dirty = false;
        finished = true;
        clearTimeout(timer);
        status(saved === false ? t[receipt] + ' · ' + t.saveFailed : t[receipt]);
        setTimeout(leave, saved === false || receipt === 'createdInBackground' ? 3000 : 1150);
      } catch (e) {
        showError(e, true);
        if (e.message === 'stale' || !Object.hasOwn(t, e.message) || e.message === 'uncertain') {
          submit.disabled = true;
          if (action === 'answer') actions.append(button(t.retry, () => cancel(start)));
        }
      } finally {
        busy = false;
        if (!finished) lockForm(false);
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
  return [row.project !== row.title && row.project, row.harness].filter(Boolean).join(' · ');
}
function icon(row) {
  const host = el('span', Array.from(row.label || '↗')[0].toUpperCase(), 'icon');
  host.setAttribute('aria-hidden', 'true');
  if (row.icon) {
    const image = new Image();
    image.alt = '';
    image.onload = () => host.replaceChildren(image);
    image.src = 'icons/' + encodeURIComponent(row.icon);
  }
  return host;
}
async function shortcuts() {
  reset(t.shortcuts, '', start);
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
      busy = true;
      lockForm(true);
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
        busy = false;
        lockForm(false);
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

function choiceMenu(kind, label, selected, options, change) {
  const group = el('div', undefined, 'choice ' + kind);
  const menu = el('div', undefined, 'options');
  menu.id = kind + '-options';
  menu.hidden = true;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  const trigger = button('', () => toggle(menu.hidden));
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-controls', menu.id);
  trigger.setAttribute('aria-expanded', 'false');
  function caption(node, item) {
    node.replaceChildren();
    if (kind === 'agent') node.append(icon(item));
    if (node === trigger && kind === 'thinking') {
      const bars = el('span', undefined, 'strength');
      bars.setAttribute('aria-hidden', 'true');
      const rank = options.indexOf(item) + 1;
      const level = ['off', 'none'].includes(item.id) ? 0 : Math.ceil((4 * rank) / options.length);
      for (let i = 0; i < 4; i++) bars.append(el('i', undefined, i < level ? 'lit' : ''));
      node.append(bars);
    }
    const text = el('strong', item.label);
    node.append(text);
    if (node === trigger) node.title = label + ' · ' + item.label;
  }
  function select(item) {
    caption(trigger, item);
    trigger.value = item.id ?? '';
    trigger.setAttribute('aria-label', label + ' · ' + item.label);
  }
  select(selected);
  let revision = 0;
  async function toggle(open) {
    const version = ++revision;
    menu.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (!open) return;
    trigger.focus();
    menu.textContent = t.loading;
    try {
      const items = typeof options === 'function' ? await options() : options;
      if (version !== revision || !group.isConnected) return;
      menu.replaceChildren();
      for (const item of items) {
        const entry = button('', () => {
          toggle(false);
          select(item);
          trigger.focus();
          change(item);
        });
        caption(entry, item);
        entry.setAttribute('aria-label', item.label);
        entry.setAttribute('role', 'menuitemradio');
        entry.setAttribute('aria-checked', String((item.id ?? '') === trigger.value));
        entry.tabIndex = -1;
        menu.append(entry);
      }
      const current = menu.querySelector('[aria-checked="true"]') ?? menu.firstElementChild;
      current?.focus({ preventScroll: true });
      if (current) menu.scrollTop = Math.max(0, current.offsetTop - current.offsetHeight * 2 - 5);
    } catch {
      if (version === revision) menu.textContent = t.loadFailed;
    }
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
      else if (event.target === trigger) menu.firstElementChild?.focus();
      else if (event.key === 'ArrowDown')
        (event.target.nextElementSibling ?? menu.firstElementChild)?.focus();
      else (event.target.previousElementSibling ?? menu.lastElementChild)?.focus();
    }
  };
  group.addEventListener('focusout', (event) => {
    if (!group.contains(event.relatedTarget)) toggle(false);
  });
  // WebKit does not focus a button on pointer down. Keep the menu open through click.
  group.onmousedown = (event) => event.preventDefault();
  group.append(trigger, menu);
  if (Array.isArray(options) && options.length === 0) trigger.disabled = true;
  return group;
}

function deliveryMenu() {
  const choices = [
    { id: 'mailbox', label: t.queue },
    { id: 'steer', label: t.steer },
  ];
  const group = choiceMenu('delivery', t.delivery, choices[0], choices, (item) =>
    status(item.id === 'steer' ? t.warn : t.hint),
  );
  actions.append(group);
  return group.firstElementChild;
}

let selectedAgent, availableAgents;
const selections = new Map();
async function agentOptions() {
  availableAgents ??= request('agents')
    .then((result) => result.agents)
    .catch((error) => {
      availableAgents = undefined;
      throw error;
    });
  return availableAgents;
}

function configureSession(row, text) {
  const token = generation;
  selectedAgent ??= { id: row.harnessId, label: row.harness, icon: row.icon };
  const settings = el('div', undefined, 'configuration');
  const agent = choiceMenu('agent', 'Agent', selectedAgent, agentOptions, switchAgent);
  keyboard.before(agent);
  actions.append(settings);
  let selection;
  function selectedIds() {
    return {
      harnessId: selectedAgent.id,
      model: selection.catalog.selectModel ? selection.model?.id : undefined,
      thinking: selection.thinking,
    };
  }
  function remember() {
    const values = selectedIds();
    // Serialize changes so closing immediately or switching twice preserves the last choice.
    saving = saving
      .then(() => request('remember', values))
      .catch(() => {
        if (token === generation && !confirming && !busy) status(t.saveFailed, true);
      });
  }
  function render() {
    const { catalog, model } = selection;
    const models = catalog.selectModel ? catalog.models : [];
    const choices = (model?.thinking ?? [])
      .map((id) => catalog.thinkingOptions.find((item) => item.id === id))
      .filter(Boolean);
    const fallback = { label: t.automatic };
    const modelMenu = choiceMenu('model', t.model, model ?? fallback, models, (item) => {
      selection.model = item;
      render();
      remember();
      settings.querySelector('.model > button').focus();
    });
    settings.replaceChildren(modelMenu);
    if (choices.length) {
      const current =
        choices.find((item) => item.id === selection.thinking) ??
        choices.find((item) => item.id === catalog.defaultThinking);
      selection.thinking = current?.id;
      const labels = choices.map((item) => ({
        id: item.id,
        label: zh && Object.hasOwn(t.levels, item.id) ? t.levels[item.id] : item.label,
      }));
      const active = labels.find((item) => item.id === selection.thinking);
      settings.append(
        choiceMenu('thinking', t.thinking, active ?? fallback, labels, (item) => {
          selection.thinking = item.id;
          remember();
        }),
      );
    } else selection.thinking = undefined;
  }
  let revision = 0;
  function switchAgent(item) {
    const loading = load(item, true);
    switching = loading;
    loading.finally(() => {
      if (switching === loading) switching = undefined;
    });
  }
  async function load(item, changed) {
    const version = ++revision;
    selectedAgent = item;
    selection = undefined;
    submit.disabled = true;
    settings.replaceChildren(el('span', t.loading));
    try {
      if (!selections.has(item.id)) {
        const catalog = await request('catalog', { harnessId: item.id });
        if (version !== revision || token !== generation) return;
        const model = catalog.models.find((option) => option.id === catalog.model);
        selections.set(item.id, { catalog, model, thinking: catalog.thinking });
      }
      selection = selections.get(item.id);
      render();
      if (changed) remember();
      submit.disabled = !dirty;
    } catch (error) {
      if (version !== revision || token !== generation) return;
      settings.replaceChildren(
        el('span', error.message === 'agentMissing' ? t.agentMissing : t.loadFailed),
        button(t.retry, () => switchAgent(item)),
      );
    }
  }
  commit(t.send, 'create', () => selection && { text: text.value, ...selectedIds() });
  submit.setAttribute('aria-label', t.send);
  submit.title = sendHint;
  load(selectedAgent, false);
  return () => !!selection;
}

function write(row) {
  reset(creating ? t.title : name(row), creating ? t.workspaceLabel : context(row), goBack);
  keyboard.hidden = !creating;
  const text = el('textarea');
  text.placeholder = creating ? t.firstMessage : t.placeholder;
  text.value = draft;
  content.append(text);
  let ready = () => true;
  if (creating) {
    document.body.classList.add('compose');
    ready = configureSession(row, text);
  } else {
    const delivery = deliveryMenu();
    commit(t.send, 'send', () => ({ id: row.id, mode: delivery.value, text: text.value }));
  }
  text.oninput = () => {
    draft = text.value;
    dirty = !!draft.trim();
    submit.disabled = !dirty || !ready();
  };
  text.oninput();
  status(creating ? sendHint : t.hint);
  text.focus();
  text.setSelectionRange(draft.length, draft.length);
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
  reset(name(row), context(row), goBack);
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
  reset(creating ? t.title : t.loading, '', goBack);
  const token = generation;
  status(t.loading);
  try {
    const row = creating ? await request('new') : (await request('target')).target;
    if (token !== generation) return;
    if (mode === 'answer') await questions(row);
    else write(row);
  } catch (e) {
    if (token !== generation) return;
    showError(e);
    actions.append(button(t.retry, start));
  }
}
// Keep the previous screen visible until the editor is ready for input.
const startup = start();
if (mode !== 'answer') await startup;
await request('ready').catch(() => status(t.unavailable, true));
