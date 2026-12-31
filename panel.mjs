const get = (id) => document.getElementById(id);
const island = get('island'),
  summary = get('summary'),
  list = get('list');
const bridge = window.codexhostWindow;
const strings = {
  zh: {
    running: '执行中',
    waiting: '待处理',
    failed: '执行失败',
    completed: '已完成',
    interrupted: '已中断',
    grip: '拖动会话岛',
    name: '会话岛',
    open: '打开会话',
    answer: '返回会话处理',
    error: '打开失败，请重试',
    tool: '调用工具',
    interface: '操作界面',
    editing: '修改文件',
    untitled: '未命名会话',
  },
  en: {
    running: 'running',
    waiting: 'waiting',
    failed: 'Failed',
    completed: 'Done',
    interrupted: 'Stopped',
    grip: 'Drag to move',
    name: 'Session Island',
    open: 'Open session',
    answer: 'Review in CodexHost',
    error: 'Could not open session. Try again.',
    tool: 'Using tools',
    interface: 'Using the interface',
    editing: 'Editing files',
    untitled: 'Untitled session',
  },
};
let words = strings.en;
let rows = [];
let expanded = false,
  leaveTimer,
  elapsedTimer,
  alertTimer,
  alertId;
let lastAlert = 0;
const cards = new Map();
function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
function hitTest() {
  if (!bridge) return;
  const { x, y, width, height } = island.getBoundingClientRect();
  bridge.setHitRegions(island.hidden ? [] : [{ x, y, width, height }]);
}
new ResizeObserver(hitTest).observe(island);
function duration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function elapsed() {
  for (const row of rows) {
    if (row.started)
      setText(cards.get(row.id).querySelector('time'), duration(Date.now() - row.started));
  }
}
function showCards() {
  const ids = new Set(rows.map((row) => row.id));
  for (const [id, button] of cards) {
    if (!ids.has(id)) {
      button.remove();
      cards.delete(id);
    }
  }
  rows.forEach((row, index) => {
    let button = cards.get(row.id);
    if (!button) {
      button = get('card').content.firstElementChild.cloneNode(true);
      cards.set(row.id, button);
      button.onclick = async () => {
        const ok = await fetch('open/' + encodeURIComponent(row.id), { method: 'POST' })
          .then((r) => r.ok)
          .catch(() => false);
        if (ok) expand(false);
        else get('error').hidden = false;
      };
    }
    if (list.children[index] !== button) list.insertBefore(button, list.children[index] || null);
    button.dataset.state = row.state;
    setText(button.querySelector('.title'), row.title || words.untitled);
    setText(button.querySelector('.badge'), words[row.state]);
    const desc = button.querySelector('.desc');
    desc.hidden = !row.progress;
    setText(desc, row.progress);
    button.title = row.progress || row.title || words.untitled;
    setText(
      button.querySelector('.sub'),
      row.state === 'waiting' ? words.answer : words[row.tool] || words.open,
    );
    if (!row.started)
      setText(button.querySelector('time'), row.duration != null ? duration(row.duration) : '');
  });
  elapsed();
  if (rows.some((row) => row.started)) elapsedTimer ??= setInterval(elapsed, 1000);
  else stopTimer();
}
function stopTimer() {
  clearInterval(elapsedTimer);
  elapsedTimer = undefined;
}
function expand(value) {
  clearTimeout(leaveTimer);
  if (value === expanded) return;
  expanded = value;
  island.classList.toggle('expanded', value);
  summary.setAttribute('aria-expanded', String(value));
  list.inert = !value;
  if (value) showCards();
  else {
    stopTimer();
    get('error').hidden = true;
  }
  headline();
}
function headline() {
  if (!rows.length) return;
  const waiting = rows.filter((r) => r.state === 'waiting').length;
  const running = rows.filter((r) => r.state === 'running').length;
  const first =
    rows.find((r) => r.state === 'waiting') || rows.find((r) => r.id === alertId) || rows[0];
  island.dataset.state = first.state;
  setText(get('headline'), expanded ? words.name : first.title || words.untitled);
  const detail =
    first.state === 'waiting'
      ? words.answer
      : first.progress || words[first.tool] || (first.duration != null ? duration(first.duration) : '');
  setText(get('preview'), detail);
  const counts = [];
  if (waiting) counts.push(waiting + ' ' + words.waiting);
  if (running) counts.push(running + ' ' + words.running);
  const result = first.state !== 'waiting' && first.state !== 'running';
  setText(
    get('count'),
    !expanded && result ? words[first.state] : counts.join(' · ') || words[first.state],
  );
}
async function chime(state) {
  if (!window.AudioContext) return;
  const audio = new AudioContext();
  try {
    if (audio.state === 'suspended')
      await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, 250))]);
    if (audio.state !== 'running') return;
    const wave = audio.createOscillator(),
      gain = audio.createGain(),
      now = audio.currentTime;
    wave.frequency.value = state === 'failed' ? 330 : state === 'waiting' ? 780 : 580;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    wave.connect(gain).connect(audio.destination);
    wave.start();
    wave.stop(now + 0.34);
    await new Promise((resolve) => (wave.onended = resolve));
  } finally {
    await audio.close();
  }
}
function render(data) {
  const language =
    data.language === 'auto' ? (navigator.language.startsWith('zh') ? 'zh' : 'en') : data.language;
  words = strings[language] || strings.en;
  document.documentElement.lang = language;
  document.title = words.name;
  get('grip').title = words.grip;
  setText(get('error'), words.error);
  rows = data.sessions;
  island.hidden = !rows.length;
  if (!rows.length) {
    expand(false);
    cards.clear();
    list.replaceChildren();
    return;
  }
  const fresh = rows.filter((r) => r.alert > lastAlert);
  if (fresh.length) {
    lastAlert = Math.max(...fresh.map((r) => r.alert));
    const event =
      fresh.find((r) => r.state === 'waiting') || fresh.find((r) => r.state === 'failed') || fresh[0];
    alertId = event.id;
    clearTimeout(alertTimer);
    alertTimer = setTimeout(() => {
      alertId = undefined;
      headline();
    }, 5000);
    island.classList.add('pulse');
    if (data.sound) chime(event.state).catch(() => console.warn('Audio unavailable'));
  }
  headline();
  if (expanded) showCards();
}
island.onanimationend = (event) => {
  if (event.animationName === 'pulse') island.classList.remove('pulse');
};
summary.onmouseenter = () => expand(true);
island.onmouseenter = () => clearTimeout(leaveTimer);
island.onmouseleave = () => {
  leaveTimer = setTimeout(() => expand(false), 240);
};
summary.onclick = () => expand(!expanded);
get('grip').onpointerdown = (e) => {
  if (e.button === 0 && bridge) {
    island.classList.add('detached');
    bridge.startDragging();
  }
};
window.onkeydown = (e) => {
  if (e.key === 'Escape') expand(false);
};
const events = new EventSource('events');
events.onmessage = async (e) => {
  const data = JSON.parse(e.data);
  if (data.place && bridge) {
    const top = Math.max(0, screen.availTop || 0);
    const ok = await fetch('place/' + screen.width + '/' + top, { method: 'POST' })
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) return;
  }
  if (bridge) island.classList.toggle('detached', window.screenY > (screen.availTop || 0) + 6);
  render(data);
};
events.onerror = () => {
  island.hidden = true;
  expand(false);
};
