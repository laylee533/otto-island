import { strings } from './strings.mjs';
const get = (id) => document.getElementById(id);
const island = get('island'),
  summary = get('summary'),
  list = get('list');
const bridge = window.codexhostWindow;
let words = strings.en;
let rows = [];
let expanded = false,
  leaveTimer,
  elapsedTimer,
  focusId,
  popupId,
  hovering = false;
let lastAlert = 0;
const cards = new Map();
let editorUrl,
  savedScroll = 0;
function compose(path) {
  if (editorUrl) return;
  fetch(path, { method: 'POST' })
    .then((response) => {
      if (!response.ok) get('error').hidden = false;
    })
    .catch(() => (get('error').hidden = false));
}
get('compose').onclick = () => compose('compose');
function edit(url, height, ready, returning) {
  if (editorUrl === url) {
    if (url && ready && !island.classList.contains('editing')) showEditor();
    return;
  }
  editorUrl = url;
  clearTimeout(leaveTimer);
  const host = get('editor');
  host.replaceChildren();
  host.hidden = !url;
  if (url) {
    savedScroll = list.scrollTop;
    hovering = false;
    stopTimer();
    const frame = document.createElement('iframe');
    frame.title = words.compose;
    frame.height = height;
    frame.src = url;
    host.append(frame);
  } else {
    island.classList.remove('editing');
    if (returning && rows.length) {
      hovering = true;
      expand(true);
      list.scrollTop = savedScroll;
      if (!island.matches(':hover'))
        leaveTimer = setTimeout(() => {
          setHover(false);
          expand(false);
        }, 2500);
    } else {
      const inside = island.matches(':hover');
      setHover(inside);
      expand(inside);
    }
  }
}
function showEditor() {
  const previous = island.offsetHeight;
  island.classList.add('editing');
  const frame = get('editor').firstElementChild;
  frame.contentWindow.focus();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  island.animate([{ height: previous + 'px' }, { height: island.offsetHeight + 'px' }], {
    duration: 190,
    easing: 'cubic-bezier(.22,.78,.26,1)',
  });
  frame.animate(
    [
      { transform: 'translateY(-5px)', opacity: 0.8 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 160, easing: 'ease-out' },
  );
}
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
    if (row.started && cards.has(row.id))
      setText(cards.get(row.id).querySelector('time'), duration(Date.now() - row.started));
  }
}
function actionText(row) {
  return [words[row.tool], row.target].filter(Boolean).join(' · ');
}
function setPlan(meter, plan) {
  meter.hidden = !plan;
  if (!plan) return;
  meter.max = plan.total;
  meter.value = plan.done;
  meter.setAttribute('aria-label', plan.step || words.plan);
}
function showCards() {
  const shown = popupId && !hovering ? rows.filter((row) => row.id === popupId) : rows;
  const ids = new Set(shown.map((row) => row.id));
  for (const [id, button] of cards) {
    if (!ids.has(id)) {
      button.remove();
      cards.delete(id);
    }
  }
  shown.forEach((row, index) => {
    let button = cards.get(row.id);
    if (!button) {
      button = get('card').content.firstElementChild.cloneNode(true);
      cards.set(row.id, button);
      button.onclick = async (event) => {
        if (event.target.closest('.reply')) return;
        const ok = await fetch('open/' + encodeURIComponent(row.id), { method: 'POST' })
          .then((r) => r.ok)
          .catch(() => false);
        if (ok) expand(false);
        else get('error').hidden = false;
      };
    }
    if (list.children[index] !== button) list.insertBefore(button, list.children[index] || null);
    button.dataset.state = row.state;
    const reply = button.querySelector('.reply');
    const approval = row.tool === 'approval';
    const label = approval ? words.review : row.state === 'waiting' ? words.answer : words.reply;
    setText(reply, row.state === 'waiting' ? label : '↩');
    reply.title = label;
    reply.setAttribute('aria-label', label);
    reply.onclick = () =>
      approval
        ? button.querySelector('.navigate').click()
        : compose('reply/' + encodeURIComponent(row.id));
    button.querySelector('.navigate').setAttribute('aria-label', row.title || words.untitled);
    const agent = button.querySelector('.agent');
    agent.hidden = !row.icon && !row.initial;
    agent.title = row.harness || '';
    setText(agent.lastElementChild, row.initial || '');
    const image = agent.firstElementChild;
    if (!row.icon) {
      image.hidden = true;
      image.removeAttribute('src');
    } else if (image.getAttribute('src') !== 'icons/' + row.icon) {
      image.hidden = true;
      image.onload = () => {
        image.hidden = false;
      };
      image.src = 'icons/' + row.icon;
    }
    setText(
      button.querySelector('.title'),
      row.title || (row.state === 'running' ? words.newChat : words.untitled),
    );
    setText(button.querySelector('.badge'), words[row.state]);
    const desc = button.querySelector('.desc');
    const action = actionText(row);
    const context = [row.project, row.harness].filter(Boolean).join(' · ');
    const starting = row.state === 'running' && !row.progress && !action && !row.plan;
    const fallback = row.state === 'completed' ? words.finished : '';
    const description = row.progress || action || (starting ? words.starting : context || fallback);
    desc.hidden = !description;
    desc.classList.toggle('starting', starting);
    setText(desc, description);
    button.title = row.progress || row.title || words.untitled;
    const plan = button.querySelector('.plan');
    plan.hidden = !row.plan;
    if (row.plan) {
      setText(plan.querySelector('.step'), row.plan.step);
      setPlan(plan.querySelector('progress'), row.plan);
      setText(plan.querySelector('.ratio'), row.plan.done + '/' + row.plan.total);
    }
    setText(button.querySelector('.sub'), row.progress ? action : action || starting ? context : '');
    if (!row.started)
      setText(button.querySelector('time'), row.duration != null ? duration(row.duration) : '');
  });
  elapsed();
  if (shown.some((row) => row.started)) elapsedTimer ??= setInterval(elapsed, 1000);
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
  get('drawer').inert = !value;
  if (value) {
    showCards();
    list.scrollTop = 0;
  } else {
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
    rows.find((r) => r.id === focusId) || rows.find((r) => r.state === 'waiting') || rows[0];
  island.dataset.state = first.state;
  const caption = get('headline');
  const text = expanded
    ? words.name
    : first.title || (first.state === 'running' ? words.newChat : words.untitled);
  if (
    !expanded &&
    caption.textContent &&
    caption.textContent !== text &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    caption.animate(
      [
        { opacity: 0.4, transform: 'translateY(3px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 170, easing: 'ease-out' },
    );
  }
  setText(caption, text);
  const detail =
    first.state === 'waiting'
      ? words[first.tool] || words.input
      : first.progress ||
        actionText(first) ||
        (first.state === 'running'
          ? words.starting
          : first.duration != null
            ? duration(first.duration)
            : '');
  setPlan(get('summaryPlan'), !expanded && first.plan);
  setText(get('preview'), detail);
  const counts = [];
  if (waiting) counts.push(waiting + ' ' + words.waiting);
  if (running) counts.push(running + ' ' + words.running);
  const result = first.state !== 'waiting' && first.state !== 'running';
  setText(
    get('count'),
    island.classList.contains('mini') && !expanded
      ? String(running)
      : result && (!expanded || popupId || first.state === 'failed')
        ? words[first.state]
        : counts.join(' · ') || words[first.state],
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
let listRevision;
function render(data) {
  const language =
    data.language === 'auto' ? (navigator.language.startsWith('zh') ? 'zh' : 'en') : data.language;
  words = strings[language] || strings.en;
  document.documentElement.lang = language;
  document.title = words.name;
  get('grip').title = data.docked ? '' : words.grip;
  setText(get('compose'), words.compose);
  get('compose').setAttribute('aria-label', words.compose);
  setText(get('error'), words.error);
  rows = data.sessions;
  const previousPopup = popupId;
  popupId = data.popupId;
  focusId = data.focusId;
  island.classList.toggle('mini', !!data.mini && !hovering);
  island.hidden = !rows.length && !data.editor;
  const returning = listRevision !== undefined && listRevision !== data.listRevision;
  listRevision = data.listRevision;
  edit(data.editor, data.editorHeight, data.editorReady, returning);
  if (!rows.length) {
    if (editorUrl) return;
    setHover(false);
    expand(false);
    cards.clear();
    list.replaceChildren();
    return;
  }
  const fresh = rows.filter((r) => r.alert > lastAlert);
  if (fresh.length) {
    lastAlert = Math.max(...fresh.map((r) => r.alert));
    const event =
      fresh.find((r) => r.id === focusId) ||
      fresh.find((r) => r.state === 'waiting') ||
      fresh.find((r) => r.state === 'failed') ||
      fresh[0];
    focusId ??= event.id;
    island.classList.add('pulse');
    if (data.sound) chime(event.state).catch(() => console.warn('Audio unavailable'));
  }
  if (editorUrl) return;
  if (!hovering && previousPopup !== popupId) {
    clearTimeout(leaveTimer);
    // Commit the compact geometry before the first automatic expansion.
    if (popupId && !expanded) void island.offsetHeight;
    expand(!!popupId);
  }
  headline();
  if (expanded) showCards();
}
island.onanimationend = (event) => {
  if (event.animationName === 'pulse') island.classList.remove('pulse');
};
let hoverRequest = Promise.resolve();
function setHover(value) {
  if (value === hovering) return;
  hovering = value;
  hoverRequest = hoverRequest
    .then(() => fetch(value ? 'hover/on' : 'hover/off', { method: 'POST' }))
    .catch(() => {});
}
island.onmouseenter = () => {
  if (editorUrl) return;
  clearTimeout(leaveTimer);
  setHover(true);
  island.classList.remove('mini');
  // Keep a popup's click target in place until the backend pins it in the list.
  if (!expanded) expand(true);
};
island.onmouseleave = () => {
  if (editorUrl) {
    hovering = false;
    return;
  }
  setHover(false);
  leaveTimer = setTimeout(() => expand(false), 240);
};
summary.onclick = () => expand(!expanded);
get('grip').onpointerdown = (e) => {
  if (e.button === 0 && bridge && !island.classList.contains('docked')) {
    island.classList.add('detached');
    bridge.startDragging();
  }
};
window.onkeydown = (e) => {
  if (editorUrl) return;
  if (e.key === 'Escape') expand(false);
};
const events = new EventSource('events');
events.onmessage = async (e) => {
  const data = JSON.parse(e.data);
  island.classList.toggle('docked', data.docked === true);
  if (data.place && bridge) {
    const top = data.docked ? 0 : Math.max(0, screen.availTop || 0);
    const alreadyDocked =
      data.docked &&
      window.screenY === 0 &&
      window.screenX === Math.round((screen.width - window.innerWidth) / 2);
    const ok =
      !alreadyDocked &&
      (await fetch('place/' + screen.width + '/' + top, { method: 'POST' })
        .then((r) => r.ok)
        .catch(() => false));
    if (ok) return;
  }
  if (bridge)
    island.classList.toggle('detached', !data.docked && window.screenY > (screen.availTop || 0) + 6);
  render(data);
};
events.onerror = () => {
  if (editorUrl) return;
  setHover(false);
  island.hidden = true;
  expand(false);
};
