const ROTATE_MS = 5000;
const MINI_MS = 15000;
const START_MS = 2500;
const RESULT_MS = 4000;

// Both renderers receive the same focus, popup and compact state. Keep a single
// deadline timer, even when many session logs are changing at the same time.
export function presentation(notify) {
  let timer,
    popup,
    selected,
    nextRotation = 0,
    quietSince = Date.now(),
    selectedAt = 0;
  let order = [];
  let prior = new Map();
  let hovering = false;
  let pinned;
  let focusId;

  function hover(value) {
    if (value === hovering) return;
    hovering = value;
    pinned = value ? focusId : undefined;
    popup = undefined;
    nextRotation = 0;
    quietSince = Date.now();
    notify();
  }

  function display(sessions, settings, initial = false) {
    clearTimeout(timer);
    const now = Date.now();
    const byId = new Map(sessions.map((row) => [row.id, row]));
    const running = sessions.filter((row) => row.state === 'running');
    const waiting = sessions.find((row) => row.state === 'waiting');
    const failure = sessions.findLast((row) => row.state === 'failed');
    const completed = sessions.filter((row) => row.state === 'completed');
    const fresh = sessions.filter((row) => {
      const last = prior.get(row.id);
      return (
        !last ||
        last.state !== row.state ||
        last.alert !== row.alert ||
        (row.turn && last.turn && row.turn !== last.turn)
      );
    });
    const changed = running.find((row) => {
      const last = prior.get(row.id);
      return (
        last &&
        (last.progress !== row.progress ||
          last.tool !== row.tool ||
          last.target !== row.target ||
          last.plan !== row.plan)
      );
    });
    if (initial || !sessions.length) {
      selected = undefined;
      pinned = undefined;
      popup = undefined;
      order = [];
      nextRotation = 0;
    }
    if (fresh.length || changed || initial) quietSince = now;
    if (
      popup &&
      (settings.autoPop === false || now >= popup.until || byId.get(popup.id)?.state !== popup.state)
    )
      popup = undefined;
    const failed = fresh.findLast((row) => row.state === 'failed');
    const attention = fresh.find((row) => row.state === 'waiting');
    const finish = fresh.findLast((row) => row.state === 'completed');
    const start = fresh.find(
      (row) => row.state === 'running' && prior.get(row.id)?.state !== 'waiting',
    );
    // A newer failure may replace a failure. Other events wait for the normal summary.
    const row = failed || (popup?.state === 'failed' ? undefined : attention || finish || start);
    if (!initial && !hovering && settings.autoPop !== false && row) {
      popup = { id: row.id, state: row.state, until: now + (row === start ? START_MS : RESULT_MS) };
    }
    // If a result is read asynchronously, leave enough time to read it in the open card.
    if (
      popup?.state === 'completed' &&
      !prior.get(popup.id)?.progress &&
      byId.get(popup.id)?.progress
    ) {
      popup.until = now + RESULT_MS;
    }
    const active = new Set(running.map((row) => row.id));
    order = order.filter((id) => active.has(id));
    for (const id of active) if (!order.includes(id)) order.push(id);
    if (!active.has(selected) || (start && !hovering)) {
      selected = start?.id || changed?.id || order[0];
      selectedAt = now;
      nextRotation = 0;
    } else if (
      !hovering &&
      changed &&
      !popup &&
      changed.id !== selected &&
      now - selectedAt >= START_MS
    ) {
      selected = changed.id;
      selectedAt = now;
      nextRotation = 0;
    }
    if (pinned && !byId.has(pinned)) pinned = undefined;
    const priority = popup || byId.get(pinned) || waiting || failure || finish || completed.at(-1);
    const mini =
      !!settings.mini &&
      running.length > 0 &&
      sessions.length === running.length &&
      !popup &&
      !hovering &&
      now - quietSince >= MINI_MS;
    let deadline = popup?.until ?? Infinity;
    if (settings.mini && running.length && sessions.length === running.length && !mini)
      deadline = Math.min(deadline, quietSince + MINI_MS);
    if (!priority && !mini && order.length > 1 && !hovering) {
      if (!nextRotation) nextRotation = now + ROTATE_MS;
      if (now >= nextRotation) {
        selected = order[(order.indexOf(selected) + 1) % order.length];
        selectedAt = now;
        nextRotation = now + ROTATE_MS;
      }
      deadline = Math.min(deadline, nextRotation);
    } else nextRotation = 0;
    if (Number.isFinite(deadline) && !hovering) timer = setTimeout(notify, Math.max(1, deadline - now));
    prior = byId;
    focusId = priority?.id || selected || sessions[0]?.id;
    return { focusId, popupId: popup?.id, pinned, mini };
  }
  return { display, hover, stop: () => clearTimeout(timer) };
}
